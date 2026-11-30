const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat('en');

let socket = null;
let audio = null;
let ticker = null;
let titleBlink = null;
let finished = false;

$('join').addEventListener('click', join);
$('again').addEventListener('click', join);
$('retry').addEventListener('click', join);
$('claim').addEventListener('click', () => send({ t: 'claim' }));
$('text').addEventListener('input', () => $('count').textContent = 200 - $('text').value.length);
$('write').addEventListener('submit', event => {
    event.preventDefault();
    const text = $('text').value.trim();
    if (text) {
        send({ t: 'write', text });
    }
});

const handlers = {
    queue: showLine,
    ready: showReady,
    inside: showInside,
    saved: ({ text }) => {
        $('write').classList.add('hidden');
        $('saved').classList.remove('hidden');
        $('saved').textContent = `Left for the next person: "${text}"`;
    },
    rejected: () => {
        $('text').value = '';
        $('text').placeholder = 'That one was not allowed. Try something else.';
    },
    over: showOver,
    missed: () => showGone('you missed your turn', 'You were not there when the room opened.'),
    busy: () => showGone('one spot per person', 'You are already in line in another tab.'),
};

async function join() {
    unlockAudio();
    finished = false;
    show('line');
    $('position').textContent = '-';
    socket = new WebSocket(await socketUrl());
    socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        handlers[message.t]?.(message);
    });
    socket.addEventListener('close', () => {
        if (!finished) {
            showGone('you lost your spot', 'The connection dropped.');
        }
    });
}

async function socketUrl() {
    const config = await fetch('/api/config').then(response => response.ok ? response.json() : {}).catch(() => ({}));
    if (config.socket) {
        return config.socket;
    }
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${protocol}://${location.host}/ws`;
}

function send(message) {
    if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
    }
}

function showLine({ position, waiting, visitors, insideLeft, eta }) {
    show('line');
    $('position').textContent = number.format(position);
    $('ahead').textContent = position === 1 ? 'You are next.' : `${number.format(position - 1)} people ahead of you`;
    $('eta').textContent = duration(eta);
    $('waiting').textContent = number.format(waiting);
    $('visitors').textContent = number.format(visitors);
    document.title = `#${number.format(position)} in line | alone`;

    stopTicker();
    if (insideLeft === null) {
        $('inside-now').textContent = '';
        return;
    }
    const until = Date.now() + insideLeft;
    const render = () => {
        const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        $('inside-now').textContent = `Someone is inside right now. ${clock(left)} left.`;
    };
    render();
    ticker = setInterval(render, 250);
}

function showReady({ seconds }) {
    show('ready');
    beep();
    blinkTitle('YOUR TURN');
    countdown(seconds, left => $('claim-left').textContent = left);
}

function showInside({ number: visitor, seconds, note }) {
    show('inside');
    stopTitleBlink();
    document.title = 'alone';
    $('number').textContent = '#' + number.format(visitor);
    $('write').classList.remove('hidden');
    $('saved').classList.add('hidden');
    $('text').value = '';
    $('count').textContent = 200;

    const quote = $('note-text');
    if (note) {
        quote.textContent = note.text;
        quote.classList.remove('empty');
        const before = visitor - note.visitor;
        $('note-by').textContent = before === 1
            ? `left by visitor #${number.format(note.visitor)}, the person right before you`
            : `left by visitor #${number.format(note.visitor)}, ${number.format(before)} visitors ago`;
    } else {
        quote.textContent = 'You are the first person ever to be here.';
        quote.classList.add('empty');
        $('note-by').textContent = 'Nobody has left anything yet.';
    }

    const bar = $('bar');
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    requestAnimationFrame(() => requestAnimationFrame(() => {
        bar.style.transition = `transform ${seconds}s linear`;
        bar.style.transform = 'scaleX(0)';
    }));
    countdown(seconds, left => $('seconds').textContent = left);
    $('text').focus();
}

function showOver({ next, wrote }) {
    finished = true;
    show('over');
    $('over-title').textContent = wrote ? 'Someone will read it.' : 'You left nothing behind.';
    $('over-sub').textContent = wrote
        ? `Visitor #${number.format(next)} sees your words next.`
        : `Visitor #${number.format(next)} gets the last note instead.`;
}

function showGone(kicker, title) {
    finished = true;
    stopTitleBlink();
    show('gone');
    $('gone-kicker').textContent = kicker;
    $('gone-title').textContent = title;
    document.title = 'alone';
}

function show(screen) {
    stopTicker();
    document.body.dataset.screen = screen;
}

function countdown(seconds, render) {
    const until = Date.now() + seconds * 1000;
    const tick = () => render(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    ticker = setInterval(tick, 200);
}

function stopTicker() {
    clearInterval(ticker);
    ticker = null;
}

function blinkTitle(text) {
    stopTitleBlink();
    let on = false;
    titleBlink = setInterval(() => {
        on = !on;
        document.title = on ? text : 'alone';
    }, 700);
}

function stopTitleBlink() {
    clearInterval(titleBlink);
    titleBlink = null;
}

// Browsers only allow sound after a click, so the context is created on "Get in line".
function unlockAudio() {
    audio ??= new AudioContext();
    audio.resume();
}

function beep() {
    if (!audio) {
        return;
    }
    const start = audio.currentTime;
    [660, 880, 1320].forEach((frequency, index) => {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start + index * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.25, start + index * 0.18 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.18 + 0.4);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start + index * 0.18);
        oscillator.stop(start + index * 0.18 + 0.45);
    });
}

function clock(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function duration(ms) {
    const minutes = Math.round(ms / 60_000);
    if (minutes < 1) {
        return 'under a minute';
    }
    if (minutes < 60) {
        return `about ${minutes} min`;
    }
    const hours = Math.floor(minutes / 60);
    return `about ${hours} h ${minutes % 60} min`;
}
