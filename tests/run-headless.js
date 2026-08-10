#!/usr/bin/env node
/* Desktop Theme — Headless Test Runner */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const THEME_DIR = path.resolve(__dirname, '..');
const PORT = 9876;

let testResult = null; // captured from page via fetch POST

const server = http.createServer((req, res) => {
    // Capture test result reports from the page
    if (req.method === 'POST' && req.url.startsWith('/__test_result__')) {
        let body = '';
        req.on('data', d => { body += d.toString(); });
        req.on('end', () => {
            try { testResult = JSON.parse(body); } catch(e) {}
            res.writeHead(200); res.end('ok');
        });
        return;
    }
    let fp = path.join(THEME_DIR, req.url.split('?')[0]);
    const mime = {'.html':'text/html','.js':'application/javascript','.css':'text/css'};
    try {
        res.writeHead(200, {'Content-Type': mime[path.extname(fp)] || 'text/plain'});
        res.end(fs.readFileSync(fp));
    } catch(e) { res.writeHead(404); res.end('404'); }
});

server.listen(PORT, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + PORT + '/tests/js/test-runner.html';
    console.log('Loading: ' + url);

    // Dedicated profile: a running GUI Firefox holds the default-profile lock,
    // which would make the headless instance exit immediately without loading.
    try { execFileSync('firefox', ['-CreateProfile', 'luci-theme-test'], { stdio: 'ignore' }); } catch (e) {}

    const ff = spawn('firefox', ['--headless', '-no-remote', '-P', 'luci-theme-test', '--screenshot', '/tmp/test-result.png', url],
        { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderr = '';
    ff.stderr.on('data', d => { stderr += d.toString(); });

    ff.on('close', () => {
        // Report test results (captured via fetch POST from the page)
        if (testResult) {
            if (testResult.failed === 0) {
                console.log('✅ Tests: ' + testResult.passed + '/' + testResult.total + ' all passed');
            } else {
                console.log('❌ Tests: ' + testResult.passed + '/' + testResult.total + ' — ' +
                    (testResult.failures || []).join(', '));
                if (testResult.details && testResult.details.length > 0) {
                    console.log('\n--- Failure details ---');
                    testResult.details.forEach(function(d) {
                        console.log('• ' + d.name);
                        if (d.msg) console.log('    ' + d.msg.replace(/\n/g, '\n    '));
                    });
                }
            }
        } else {
            console.log('⚠ No test result received (fetch may have failed)');
        }

        // Extract JS errors, excluding Firefox internals
        const ourErrors = stderr.split('\n').filter(l =>
            (l.includes('JavaScript error:') || l.includes('ReferenceError:') ||
             l.includes('TypeError:') || l.includes('SyntaxError:') || l.includes('Error:')) &&
            !l.includes('resource://') && !l.includes('AsyncShutdown') &&
            !l.includes('snapd') && !l.includes('GLib') &&
            !l.includes('update.go') && !l.includes('cannot change mount')
        );

        if (ourErrors.length > 0) {
            console.log('\n❌ JS ERRORS (' + ourErrors.length + '):');
            ourErrors.forEach(e => console.log('  ' + e));
        } else {
            console.log('✅ No JS errors from our code');
        }

        const ss = '/tmp/test-result.png';
        if (fs.existsSync(ss)) {
            console.log('Screenshot: ' + ss + ' (' + (fs.statSync(ss).size/1024).toFixed(1) + ' KB)');
        }

        server.close();
        const testFailed = testResult && testResult.failed > 0;
        const hasErrors = testFailed || ourErrors.length > 0;
        process.exit(hasErrors ? 1 : 0);
    });

    setTimeout(() => { ff.kill(); server.close(); process.exit(1); }, 15000);
});
