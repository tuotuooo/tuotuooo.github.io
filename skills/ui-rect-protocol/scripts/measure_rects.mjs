#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const args = {
    url: '',
    selectors: [],
    viewport: '1440x900',
    dpr: 1,
    scrollTo: '',
    wait: 2500,
    port: 0,
    edge: '',
    userDataDir: '',
    out: ''
  };
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) continue;
    const eq = raw.indexOf('=');
    const key = eq > -1 ? raw.slice(2, eq) : raw.slice(2);
    const next = () => {
      if (eq > -1) return raw.slice(eq + 1);
      i++;
      return argv[i];
    };
    switch (key) {
      case 'url': args.url = next(); break;
      case 'selector': args.selectors.push(next()); break;
      case 'selectors': args.selectors.push(...String(next()).split(',').map(s => s.trim()).filter(Boolean)); break;
      case 'viewport': args.viewport = next(); break;
      case 'dpr': args.dpr = Number(next()); break;
      case 'scroll-to': args.scrollTo = next(); break;
      case 'wait': args.wait = Number(next()); break;
      case 'port': args.port = Number(next()); break;
      case 'edge': args.edge = next(); break;
      case 'user-data-dir': args.userDataDir = next(); break;
      case 'out': args.out = next(); break;
      default: throw new Error(`Unknown option: --${key}`);
    }
  }
  return args;
}

function parseViewport(value) {
  const m = String(value).match(/^(\d+)\s*[x,]\s*(\d+)$/i);
  if (!m) throw new Error(`Invalid --viewport: ${value}. Use WxH, e.g. 1440x900.`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

function findBrowser(explicit) {
  const candidates = [
    explicit,
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === explicit && explicit && !fs.existsSync(candidate)) {
      throw new Error(`Browser not found at --edge path: ${candidate}`);
    }
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('No browser found. Set EDGE_PATH / CHROME_PATH or pass --edge.');
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function getWsUrl(port) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error(`No CDP page found on port ${port}.`);
}

function snapshotExpression(selectors) {
  return `(function(){
    function r2(n){ return Math.round(Number(n)*100)/100; }
    function rectOf(r){
      return {
        x:r2(r.x), y:r2(r.y), w:r2(r.width), h:r2(r.height),
        top:r2(r.top), right:r2(r.right), bottom:r2(r.bottom), left:r2(r.left)
      };
    }
    var out = {
      baseline:{
        url:location.href,
        viewport:{width:innerWidth,height:innerHeight},
        dpr:devicePixelRatio,
        scroll:{x:scrollX,y:scrollY},
        doc:{width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},
        timestamp:new Date().toISOString()
      },
      items:[]
    };
    ${JSON.stringify(selectors)}.forEach(function(raw){
      var pseudo = null;
      var base = String(raw);
      var m = base.match(/::(before|after)\$/);
      if (m) { pseudo = '::' + m[1]; base = base.slice(0, -m[0].length); }
      var els = [];
      try { els = Array.prototype.slice.call(document.querySelectorAll(base)); }
      catch (e) { out.items.push({selector:raw, count:0, error:String(e)}); return; }
      var item = {selector:raw, count:els.length, elements:[]};
      els.forEach(function(el, i){
        var r = el.getBoundingClientRect();
        var cs = getComputedStyle(el);
        var entry = {
          index:i,
          rect:rectOf(r),
          style:{
            position:cs.position,
            display:cs.display,
            visibility:cs.visibility,
            opacity:cs.opacity,
            zIndex:cs.zIndex,
            transform:cs.transform
          }
        };
        if (pseudo) {
          var ps = getComputedStyle(el, pseudo);
          entry.pseudo = {
            name:pseudo,
            content:ps.content,
            display:ps.display,
            position:ps.position,
            top:ps.top,
            left:ps.left,
            width:ps.width,
            height:ps.height,
            opacity:ps.opacity,
            zIndex:ps.zIndex
          };
        }
        item.elements.push(entry);
      });
      out.items.push(item);
    });
    return out;
  })()`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url) throw new Error('Missing required --url.');
  if (!args.selectors.length) throw new Error('Provide at least one --selector or --selectors.');
  const vp = parseViewport(args.viewport);
  const browser = findBrowser(args.edge);
  const port = args.port || (9300 + process.pid % 500);
  const userDataDir = args.userDataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'rect-probe-'));

  const edge = spawn(browser, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--window-size=${vp.width},${vp.height}`,
    `--force-device-scale-factor=${args.dpr}`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    const wsUrl = await getWsUrl(port);
    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let id = 0;
    const pending = new Map();
    const consoleErrors = [];
    ws.onmessage = event => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params.exceptionDetails.text);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map(a => a.value || a.description).join(' '));
      }
    };

    const send = (method, params = {}) => new Promise(resolve => {
      const msgId = ++id;
      pending.set(msgId, resolve);
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
    const evaluate = async expression => {
      const res = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true
      });
      if (res.result?.exceptionDetails) {
        throw new Error(res.result.exceptionDetails.text || 'Evaluation failed.');
      }
      return res.result?.result?.value;
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: args.dpr,
      mobile: false
    });
    await send('Page.navigate', { url: args.url });
    await sleep(args.wait);

    if (args.scrollTo) {
      await evaluate(`(function(sel){
        if (sel === 'top') { window.scrollTo(0,0); return; }
        if (sel === 'bottom') { window.scrollTo(0, document.documentElement.scrollHeight); return; }
        var el = document.querySelector(sel);
        if (el) el.scrollIntoView({block:'start',behavior:'instant'});
      })(${JSON.stringify(args.scrollTo)})`);
      await sleep(300);
    }

    const snapshot = await evaluate(snapshotExpression(args.selectors));
    snapshot.consoleErrors = consoleErrors;
    const json = JSON.stringify(snapshot, null, 2);
    if (args.out) {
      const outPath = path.resolve(args.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, json, 'utf8');
      process.stdout.write(`Wrote ${outPath}\n`);
    }
    process.stdout.write(json + '\n');
  } finally {
    if (ws) ws.close();
    edge.kill('SIGKILL');
  }
}

main().catch(err => {
  process.stderr.write(`measure_rects: ${err.message}\n`);
  process.exit(1);
});
