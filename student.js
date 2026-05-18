// =====================================================
// student.js — Student Exam Socket Logic
// =====================================================

const socket = io();

// Read session data
const studentName = sessionStorage.getItem('studentName');
const studentRoll = sessionStorage.getItem('studentRoll');
const examRoom    = sessionStorage.getItem('examRoom');

if (!studentName || !studentRoll || !examRoom) {
    window.location.href = '/';
}

// Update info bar
document.getElementById('student-info-label').textContent = `Student: ${studentName}`;
document.getElementById('room-info-label').textContent    = `Room: ${examRoom}`;

let warnings = 0;
let examSubmitted = false;

// =====================================================
// Connection
// =====================================================
socket.on('connect', () => {
    setConn(true);
    const deviceInfo = {
        userAgent: navigator.userAgent,
        screen: `${window.screen.width}x${window.screen.height}`,
        language: navigator.language
    };
    socket.emit('student:join', { name: studentName, rollNo: studentRoll, examRoom, deviceInfo });
});

socket.on('disconnect', () => setConn(false));
socket.on('reconnect', () => {
    const deviceInfo = {
        userAgent: navigator.userAgent,
        screen: `${window.screen.width}x${window.screen.height}`,
        language: navigator.language
    };
    socket.emit('student:join', { name: studentName, rollNo: studentRoll, examRoom, deviceInfo });
});

socket.on('server:ping', () => {
    socket.volatile.emit('student:pong');
});

function setConn(on) {
    const el  = document.getElementById('conn-indicator');
    const txt = document.getElementById('conn-text');
    el.className  = 'conn-indicator ' + (on ? 'online' : 'offline');
    txt.textContent = on ? 'Live Connected' : 'Disconnected';
}

socket.on('student:joined', ({ message, questions }) => {
    showNotification(message, 6000);
    renderQuestions(questions);
});

function renderQuestions(questions) {
    const container = document.getElementById('questions-container');
    const nav = document.getElementById('q-navigator');
    container.innerHTML = '';
    nav.innerHTML = '';

    questions.forEach((q, index) => {
        // Question card
        const div = document.createElement('div');
        div.className = 'question-card';
        div.id = q.id;
        div.innerHTML = `
            <div class="q-number">Q${index + 1} of ${questions.length}</div>
            <p class="q-text">${q.text}</p>
            <div class="q-options">
                ${Object.entries(q.options).map(([val, text]) => `
                    <label class="option" id="opt-${q.id}-${val}">
                        <input type="radio" name="${q.id}" value="${val}"> ${text}
                    </label>
                `).join('')}
            </div>
        `;
        container.appendChild(div);

        // Navigator button
        const btn = document.createElement('button');
        btn.className = 'q-nav-btn';
        btn.id = `nav-${q.id}`;
        btn.textContent = index + 1;
        btn.onclick = () => {
            document.getElementById(q.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
            document.querySelectorAll('.q-nav-btn').forEach(b => b.classList.remove('current'));
            btn.classList.add('current');
        };
        nav.appendChild(btn);
    });

    // Visual feedback on answer selection
    document.querySelectorAll('.option input').forEach(inp => {
        inp.addEventListener('change', () => {
            // Remove selected class from siblings
            document.querySelectorAll(`label[id^="opt-${inp.name}"]`).forEach(l => l.classList.remove('selected'));
            inp.parentElement.classList.add('selected');
            document.getElementById(inp.name).classList.add('answered');
            document.getElementById(`nav-${inp.name}`).classList.add('answered');
            countAnswered();
        });
    });

    document.getElementById('answered-count').textContent = `0/${questions.length} Answered`;
    document.getElementById('stat-answered').textContent = '0';
    document.getElementById('stat-unanswered').textContent = questions.length;

    // Subject badge from room
    const subjectMap = {
        'ROOM-A': 'Computer Science', 'ROOM-B': 'Mathematics',
        'ROOM-C': 'Physics', 'ROOM-D': 'General Aptitude'
    };
    const badge = document.getElementById('exam-subject-badge');
    if (badge) badge.textContent = subjectMap[examRoom] || examRoom;
}

// =====================================================
// Warnings
// =====================================================
socket.on('student:warning', ({ message, warnings: w }) => {
    warnings = w;
    updateWarningBadge();
    showWarningBanner(message);
    flashCamera('red');
});

function updateWarningBadge() {
    document.getElementById('warning-count').textContent = warnings;
    const badge = document.getElementById('warning-badge');
    badge.style.background = warnings >= 3
        ? 'rgba(239,68,68,.25)' : 'rgba(245,158,11,.15)';
    badge.style.borderColor = warnings >= 3
        ? 'rgba(239,68,68,.5)' : 'rgba(245,158,11,.3)';
    badge.style.color = warnings >= 3 ? '#ef4444' : '#f59e0b';
}

function showWarningBanner(msg, duration = 5000) {
    const banner = document.getElementById('warning-banner');
    document.getElementById('warning-text').textContent = msg;
    banner.classList.remove('hidden');
    setTimeout(() => banner.classList.add('hidden'), duration);
}

// =====================================================
// Notifications from Admin
// =====================================================
socket.on('student:notification', ({ from, message }) => {
    showNotification(`📢 ${from}: ${message}`, 8000);
    addProctorMessage(from, message);
});

socket.on('exam:announcement', ({ from, message }) => {
    showNotification(`📣 Announcement: ${message}`, 10000);
    addProctorMessage(`📢 ${from}`, message);
});

// =====================================================
// Removed from Exam
// =====================================================
socket.on('student:removed', ({ message }) => {
    examSubmitted = true;  // prevent further activity tracking
    document.getElementById('removed-msg').textContent = message;
    document.getElementById('removed-overlay').classList.remove('hidden');
});

// =====================================================
// Exam Submitted Confirmation
// =====================================================
socket.on('student:exam_submitted', ({ message, submittedAt, score, total }) => {
    document.getElementById('submitted-overlay').classList.remove('hidden');
    document.getElementById('submitted-time').textContent =
        `Submitted at: ${new Date(submittedAt).toLocaleTimeString()}`;

    const pct = Math.round((score / total) * 100);
    let grade = 'F', gradeColor = '#ef4444';
    if (pct >= 90) { grade = 'A+'; gradeColor = '#22c55e'; }
    else if (pct >= 80) { grade = 'A'; gradeColor = '#22c55e'; }
    else if (pct >= 70) { grade = 'B'; gradeColor = '#3b82f6'; }
    else if (pct >= 60) { grade = 'C'; gradeColor = '#f59e0b'; }
    else if (pct >= 40) { grade = 'D'; gradeColor = '#f59e0b'; }

    document.getElementById('score-display').innerHTML = `
        <span class="score-big">${score}/${total}</span>
        <div class="score-label">${pct}% correct</div>
        <span class="score-grade" style="color:${gradeColor}">Grade: ${grade}</span>
    `;

    stopTimer();
    clearInterval(faceInterval);
    clearInterval(noiseInterval);
});

// =====================================================
// Proctoring: Tab Visibility Detection
// =====================================================
document.addEventListener('visibilitychange', () => {
    if (examSubmitted) return;
    if (document.hidden) {
        emitActivity('tab_switch', 'Student switched browser tab');
        updateAIChip('chip-tab', 'red', '⚠ Tab Left');
        flashCamera('yellow');
    } else {
        updateAIChip('chip-tab', 'green', 'Tab Active');
    }
});

document.addEventListener('copy', (e) => {
    if (examSubmitted) return;
    e.preventDefault();
    emitActivity('copy_paste_attempt', 'Student attempted to copy text');
    showWarningBanner('Copying is not allowed during the exam!', 4000);
});

document.addEventListener('paste', (e) => {
    if (examSubmitted) return;
    e.preventDefault();
    emitActivity('copy_paste_attempt', 'Student attempted to paste text');
    showWarningBanner('Pasting is not allowed during the exam!', 4000);
});

document.addEventListener('mouseleave', () => {
    if (examSubmitted) return;
    emitActivity('mouse_leave_window', 'Mouse cursor left the exam window');
    updateAIChip('chip-tab', 'yellow', '⚠ Mouse Out');
});

document.addEventListener('mouseenter', () => {
    if (examSubmitted) return;
    if (!document.hidden) updateAIChip('chip-tab', 'green', 'Tab Active');
});

function requestFullScreen() {
    const el = document.documentElement;
    if (el.requestFullscreen) {
        el.requestFullscreen().catch(err => console.log(err));
    } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
    }
}

document.addEventListener('fullscreenchange', () => {
    if (examSubmitted) return;
    if (!document.fullscreenElement) {
        emitActivity('fullscreen_exit', 'Student exited full-screen mode');
        showWarningBanner('Please return to full-screen mode immediately!', 5000);
        updateAIChip('chip-tab', 'red', '⚠ Screen Exited');
        flashCamera('red');
    } else {
        updateAIChip('chip-tab', 'green', 'Screen OK');
    }
});

// =====================================================
// Proctoring: Simulated Face / Noise Detection
// =====================================================
let faceInterval = null;
let noiseInterval = null;

function startAISimulation() {
    // Simulate face detection events randomly
    faceInterval = setInterval(() => {
        if (examSubmitted) return;
        const rand = Math.random();
        if (rand < 0.08) {
            emitActivity('face_lost', 'Face not detected in frame');
            updateAIChip('chip-face', 'red', '⚠ Face Lost');
            setCameraFace('😶', 'Face Not Detected', '#ef4444');
            setTimeout(() => {
                updateAIChip('chip-face', 'green', 'Face OK');
                setCameraFace('😐', 'Face Detected', '#22c55e');
            }, 4000);
        } else if (rand < 0.12) {
            emitActivity('multiple_faces', 'Multiple faces detected in frame');
            updateAIChip('chip-face', 'red', '⚠ Multiple Faces');
            setCameraFace('👥', 'Multiple Faces!', '#ef4444');
            setTimeout(() => {
                updateAIChip('chip-face', 'green', 'Face OK');
                setCameraFace('😐', 'Face Detected', '#22c55e');
            }, 4000);
        }
    }, 8000);

    // Simulate noise detection
    noiseInterval = setInterval(() => {
        if (examSubmitted) return;
        if (Math.random() < 0.1) {
            emitActivity('noise_detected', 'Unusual noise level detected');
            updateAIChip('chip-noise', 'yellow', '⚠ Noise');
            setTimeout(() => updateAIChip('chip-noise', 'green', 'Quiet'), 3000);
        }
    }, 12000);
}

function emitActivity(type, detail) {
    if (examSubmitted) return;
    socket.emit('student:activity', { type, detail });
}

function updateAIChip(id, color, text) {
    const chip = document.getElementById(id);
    if (!chip) return;
    chip.querySelector('.chip-dot').className = `chip-dot ${color}`;
    chip.childNodes[1].textContent = ' ' + text;
}

function setCameraFace(emoji, statusText, color) {
    document.getElementById('cameraFace').textContent = emoji;
    const el = document.getElementById('cameraStatus');
    el.textContent = statusText;
    el.style.color = color;
}

function flashCamera(color) {
    const view = document.getElementById('cameraView');
    view.style.borderColor = color === 'red' ? '#ef4444' : '#f59e0b';
    view.style.boxShadow = `0 0 20px ${color === 'red' ? 'rgba(239,68,68,.4)' : 'rgba(245,158,11,.4)'}`;
    setTimeout(() => {
        view.style.borderColor = 'var(--border)';
        view.style.boxShadow = 'none';
    }, 2000);
}

// =====================================================
// Answer Tracking
// =====================================================
function countAnswered() {
    const questions = document.querySelectorAll('.question-card');
    const total = questions.length;
    let answered = 0;
    questions.forEach(q => {
        if (document.querySelector(`input[name="${q.id}"]:checked`)) answered++;
    });
    const unanswered = total - answered;
    document.getElementById('answered-count').textContent = `${answered}/${total} Answered`;
    document.getElementById('stat-answered').textContent = answered;
    document.getElementById('stat-unanswered').textContent = unanswered;
    // Update progress bar
    const pct = total > 0 ? (answered / total) * 100 : 0;
    document.getElementById('progress-bar').style.width = pct + '%';
    return answered;
}

document.querySelectorAll('.option input').forEach(inp => {
    inp.addEventListener('change', countAnswered);
});

// =====================================================
// Submit Exam
// =====================================================
function submitExam() {
    if (examSubmitted) return;
    const questions = document.querySelectorAll('.question-card');
    const total = questions.length;
    const answered = countAnswered();
    if (answered < total) {
        if (!confirm(`You have only answered ${answered}/${total} questions. Submit anyway?`)) return;
    }
    const answers = [];
    questions.forEach(q => {
        const sel = document.querySelector(`input[name="${q.id}"]:checked`);
        answers.push({ question: q.id, answer: sel ? sel.value : null });
    });
    examSubmitted = true;
    stopTimer();
    clearInterval(faceInterval);
    clearInterval(noiseInterval);
    socket.emit('student:submit_exam', { answers });
    document.getElementById('submitExamBtn').disabled = true;
    document.getElementById('submitExamBtn').textContent = '⏳ Submitting...';
}

// =====================================================
// Exam Timer
// =====================================================
let timerSeconds = 90 * 60; // 90 minutes
let timerInterval = null;

function startTimer() {
    timerInterval = setInterval(() => {
        timerSeconds--;
        if (timerSeconds <= 0) {
            timerSeconds = 0;
            clearInterval(timerInterval);
            if (!examSubmitted) submitExam();
        }
        updateTimerDisplay();
        // Turn red in last 5 minutes
        if (timerSeconds <= 300) {
            document.getElementById('exam-timer').style.color = '#ef4444';
        }
    }, 1000);
}

function stopTimer() { clearInterval(timerInterval); }

function updateTimerDisplay() {
    const h = String(Math.floor(timerSeconds / 3600)).padStart(2, '0');
    const m = String(Math.floor((timerSeconds % 3600) / 60)).padStart(2, '0');
    const s = String(timerSeconds % 60).padStart(2, '0');
    document.getElementById('timer-display').textContent = `${h}:${m}:${s}`;
}

// =====================================================
// Proctor Messages Panel
// =====================================================
function addProctorMessage(from, message) {
    const box = document.getElementById('proctor-messages');
    const empty = box.querySelector('.proctor-msg-empty');
    if (empty) empty.remove();

    const div = document.createElement('div');
    div.className = 'proctor-msg';
    div.innerHTML = `
        <div class="pm-from">📡 ${from}</div>
        <div>${message}</div>
        <div class="pm-time">${new Date().toLocaleTimeString()}</div>`;
    box.prepend(div);
}

// =====================================================
// Student → Admin Chat
// =====================================================
socket.on('chat:message', (msg) => {
    if (msg.role === 'admin') {
        addProctorMessage(msg.sender, msg.message);
    }
});

function sendStudentChat() {
    const inp = document.getElementById('student-chat-text');
    const msg = inp.value.trim();
    if (!msg) return;
    socket.emit('chat:message', { sender: `${studentName} (${studentRoll})`, role: 'student', message: msg });
    inp.value = '';
    showNotification('Message sent to proctor ✓', 2000);
}

function studentChatKey(e) {
    if (e.key === 'Enter') sendStudentChat();
}

// =====================================================
// Notification Toast
// =====================================================
function showNotification(msg, duration = 5000) {
    const area = document.getElementById('notification-area');
    const div = document.createElement('div');
    div.className = 'notif-item';
    div.textContent = msg;
    area.appendChild(div);
    setTimeout(() => div.remove(), duration);
}

// =====================================================
// Init
// =====================================================

function startExamReal() {
    document.getElementById('start-overlay').classList.add('hidden');
    requestFullScreen();
    startTimer();
    startAISimulation();
}
