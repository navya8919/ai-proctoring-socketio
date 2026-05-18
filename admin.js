// =====================================================
// admin.js — Admin Dashboard Socket Logic
// =====================================================

const socket = io();
const adminName = sessionStorage.getItem('adminName') || 'Admin';
if (!sessionStorage.getItem('role') || sessionStorage.getItem('role') !== 'admin') {
    window.location.href = '/';
}

document.getElementById('admin-greeting').textContent = `Welcome, ${adminName}`;

// Track students locally
const studentsMap = {};
let currentFilter = 'all';
let allActivities = [];

// Live Clock
function updateClock() {
    const el = document.getElementById('live-clock');
    if (el) el.textContent = new Date().toLocaleTimeString();
}
setInterval(updateClock, 1000);
updateClock();

// =====================================================
// Connection
// =====================================================
socket.on('connect', () => {
    setConn(true);
    socket.emit('admin:join', { name: adminName });
});
socket.on('disconnect', () => setConn(false));

function setConn(on) {
    const el = document.getElementById('conn-indicator');
    const txt = document.getElementById('conn-text');
    el.className = 'conn-indicator ' + (on ? 'online' : 'offline');
    txt.textContent = on ? 'Live Connected' : 'Disconnected';
}

// =====================================================
// Receive snapshot on join
// =====================================================
socket.on('admin:snapshot', ({ students, chatHistory }) => {
    students.forEach(s => { studentsMap[s.id] = s; });
    renderStudentGrid();
    updateStats();
    // Restore chat history
    chatHistory.forEach(m => appendChat(m));
    // Populate notify dropdown
    rebuildNotifyDropdown();
});

// =====================================================
// Student Events
// =====================================================
socket.on('admin:student_joined', ({ student }) => {
    studentsMap[student.id] = student;
    renderStudentGrid();
    updateStats();
    rebuildNotifyDropdown();
    allActivities.unshift({ type:'joined', icon:'🟢', studentName:student.name, rollNo:student.rollNo, detail:`Joined ${student.examRoom}`, time:new Date().toLocaleTimeString() });
    renderActivityFeed();
    showToast(`${student.name} joined ${student.examRoom}`, 'info');
});

socket.on('admin:student_disconnected', ({ student }) => {
    if (studentsMap[student.id]) studentsMap[student.id].status = 'disconnected';
    renderStudentGrid();
    updateStats();
    allActivities.unshift({ type:'disconnected', icon:'🔴', studentName:student.name, rollNo:student.rollNo, detail:'Disconnected from exam', time:new Date().toLocaleTimeString() });
    renderActivityFeed();
    showToast(`${student.name} disconnected`, 'warning');
});

socket.on('admin:student_updated', ({ student }) => {
    studentsMap[student.id] = student;
    renderStudentGrid();
    updateStats();
});

socket.on('admin:exam_submitted', ({ student, score, total }) => {
    if (studentsMap[student.id]) {
        studentsMap[student.id].status = 'submitted';
        studentsMap[student.id].score = score;
        studentsMap[student.id].totalQuestions = total;
    }
    renderStudentGrid();
    updateStats();
    allActivities.unshift({ type:'submitted', icon:'✅', studentName:student.name, rollNo:student.rollNo, detail:`Submitted exam — Score: ${score}/${total}`, time:new Date().toLocaleTimeString() });
    renderActivityFeed();
    showToast(`${student.name} submitted (Score: ${score}/${total})`, 'success');
});

socket.on('admin:latency_update', (latencies) => {
    latencies.forEach(l => {
        if (studentsMap[l.id]) studentsMap[l.id].latency = l.latency;
        const pingEl = document.getElementById(`ping-${l.id}`);
        if (pingEl) {
            pingEl.textContent = `${l.latency}ms`;
            pingEl.style.color = l.latency > 200 ? '#ef4444' : (l.latency > 100 ? '#f59e0b' : '#22c55e');
        }
    });
});

// =====================================================
// Activity Feed
// =====================================================
socket.on('admin:activity_update', (act) => {
    const icons = { tab_switch: '🔄', face_lost: '👻', multiple_faces: '👥', noise_detected: '🔊', idle: '💤', copy_paste_attempt: '📋', fullscreen_exit: '⛶', mouse_leave_window: '🖱️' };
    const icon = icons[act.type] || '⚡';
    allActivities.unshift({ ...act, icon, time: new Date().toLocaleTimeString() });
    if (allActivities.length > 100) allActivities.pop();
    renderActivityFeed();

    // Update warnings in map
    if (studentsMap[act.studentId]) {
        studentsMap[act.studentId].warnings = act.warnings || studentsMap[act.studentId].warnings;
        if (studentsMap[act.studentId].warnings >= 3) studentsMap[act.studentId].status = 'flagged';
    }
    renderStudentGrid();
    updateStats();
    updateHealthPanel();

    const isAlert = ['tab_switch','face_lost','multiple_faces','copy_paste_attempt','fullscreen_exit'].includes(act.type);
    if (isAlert) showToast(`⚠ ${act.studentName}: ${act.type.replace(/_/g,' ')}`, 'warning');
});

function renderActivityFeed(filterType = null) {
    const type = filterType || (document.getElementById('activity-filter')?.value || 'all');
    const feed = document.getElementById('activity-feed');
    const filtered = type === 'all' ? allActivities : allActivities.filter(a => a.type === type);
    if (!filtered.length) { feed.innerHTML = '<div class="activity-empty">No activities match this filter...</div>'; return; }
    feed.innerHTML = filtered.map(act => `
        <div class="activity-item ${act.type}">
            <div class="act-icon">${act.icon || '⚡'}</div>
            <div class="act-body">
                <div class="act-name">${act.studentName} <span style="color:var(--muted);font-weight:400;font-size:.76rem;">(${act.rollNo})</span></div>
                <div class="act-detail">${act.type.replace(/_/g,' ')} — ${act.detail}${act.warnings ? ` — ⚠ ${act.warnings} warnings` : ''}</div>
            </div>
            <div class="act-time">${act.time || ''}</div>
        </div>`).join('');
}

function filterActivity(type) { renderActivityFeed(type); }

function clearActivity() {
    allActivities = [];
    document.getElementById('activity-feed').innerHTML = '<div class="activity-empty">No activities yet...</div>';
}

// =====================================================
// Student Grid Rendering
// =====================================================
function renderStudentGrid() {
    const grid = document.getElementById('student-grid');
    const students = Object.values(studentsMap).filter(s => {
        if (currentFilter === 'all') return true;
        return s.status === currentFilter;
    });

    if (!students.length) {
        grid.innerHTML = `<div class="empty-state"><div class="empty-icon">👀</div><p>No students match this filter.</p></div>`;
        return;
    }
    grid.innerHTML = students.map(s => `
        <div class="student-card ${s.status}" id="sc-${s.id}" onclick="openModal('${s.id}')">
            ${s.warnings > 0 ? `<div class="sc-warnings">${s.warnings}</div>` : ''}
            <div class="sc-avatar">🧑</div>
            <div class="sc-name">${s.name}</div>
            <div class="sc-roll">${s.rollNo}</div>
            <div class="sc-room">${s.examRoom}</div>
            <div class="sc-status ${s.status}">
                <span>${statusLabel(s.status)}</span>
            </div>
            ${s.score !== undefined ? `<div style="font-size: .75rem; margin-top: 5px; font-weight: 700; color: var(--green)">🏆 Score: ${s.score}/${s.totalQuestions}</div>` : ''}
            <div style="font-size: 0.75rem; margin-top: 5px; color: ${s.latency > 200 ? '#ef4444' : (s.latency > 100 ? '#f59e0b' : '#22c55e')}" id="ping-${s.id}">
                ${s.latency || 0}ms
            </div>
            <div class="sc-actions" onclick="event.stopPropagation()">
                <button class="sc-btn" onclick="warnStudent('${s.id}')">⚠ Warn</button>
                <button class="sc-btn danger" onclick="removeStudent('${s.id}')">🚫 Remove</button>
            </div>
        </div>`).join('');
}

function statusLabel(s) {
    return { active:'🟢 Active', flagged:'⚠ Flagged', submitted:'✅ Done', disconnected:'🔴 Gone', removed:'🚫 Removed' }[s] || s;
}

function filterStudents(filter, btn) {
    currentFilter = filter;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderStudentGrid();
}

// =====================================================
// Stats
// =====================================================
function updateStats() {
    const all = Object.values(studentsMap);
    const active = all.filter(s => !['disconnected','removed'].includes(s.status)).length;
    const flagged = all.filter(s => s.status === 'flagged').length;
    const submitted = all.filter(s => s.status === 'submitted').length;
    const rooms = [...new Set(all.map(s => s.examRoom).filter(Boolean))].length;
    document.getElementById('total-students').textContent = active;
    document.getElementById('flagged-count').textContent = flagged;
    document.getElementById('submitted-count').textContent = submitted;
    document.getElementById('active-rooms-count').textContent = rooms;
    updateHealthPanel();
    updateLeaderboard();
}

function getRisk(s) {
    if (s.warnings >= 5) return { label: 'HIGH', cls: 'risk-high' };
    if (s.warnings >= 2) return { label: 'MEDIUM', cls: 'risk-medium' };
    return { label: 'LOW', cls: 'risk-low' };
}

function getGrade(score, total) {
    const pct = total > 0 ? (score / total) * 100 : 0;
    if (pct >= 90) return { grade: 'A+', cls: 'grade-A' };
    if (pct >= 80) return { grade: 'A', cls: 'grade-A' };
    if (pct >= 70) return { grade: 'B', cls: 'grade-B' };
    if (pct >= 60) return { grade: 'C', cls: 'grade-C' };
    return { grade: 'F', cls: 'grade-F' };
}

function updateLeaderboard() {
    const submitted = Object.values(studentsMap)
        .filter(s => s.status === 'submitted' && s.score !== undefined)
        .sort((a, b) => b.score - a.score);
    const tbody = document.getElementById('leaderboard-body');
    if (!tbody) return;
    if (!submitted.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="lb-empty">No results yet. Waiting for submissions...</td></tr>';
        return;
    }
    tbody.innerHTML = submitted.map((s, i) => {
        const rank = i + 1;
        const rankClass = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : '';
        const risk = getRisk(s);
        const { grade, cls } = getGrade(s.score, s.totalQuestions);
        const pct = s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0;
        return `<tr>
            <td><span class="lb-rank ${rankClass}">${rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}</span></td>
            <td><strong>${s.name}</strong></td>
            <td style="color:var(--muted)">${s.rollNo}</td>
            <td style="color:var(--accent);font-size:.8rem">${s.examRoom}</td>
            <td class="lb-score">${s.score}/${s.totalQuestions} <span style="color:var(--muted);font-size:.75rem">(${pct}%)</span></td>
            <td><span class="grade-badge ${cls}">${grade}</span></td>
            <td style="color:${s.warnings > 0 ? 'var(--yellow)' : 'var(--muted)'}">${s.warnings}</td>
            <td><span class="risk-badge ${risk.cls}">${risk.label}</span></td>
            <td><span class="sc-status submitted">✅ Done</span></td>
        </tr>`;
    }).join('');
}

function updateHealthPanel() {
    const all = Object.values(studentsMap);
    const avgLat = all.length ? Math.round(all.reduce((s,x) => s + (x.latency||0), 0) / all.length) : null;
    const submitted = all.filter(s => s.score !== undefined);
    const avgScore = submitted.length ? (submitted.reduce((s,x) => s + x.score, 0) / submitted.length).toFixed(1) : null;
    const totalWarnings = all.reduce((s,x) => s + (x.warnings||0), 0);
    const riskLevel = totalWarnings > 10 ? 'HIGH' : totalWarnings > 4 ? 'MEDIUM' : 'LOW';
    const riskClass = riskLevel === 'HIGH' ? 'danger' : riskLevel === 'MEDIUM' ? 'warn' : 'good';
    const latClass = avgLat > 200 ? 'danger' : avgLat > 100 ? 'warn' : 'good';

    const latEl = document.getElementById('health-latency');
    const scoreEl = document.getElementById('health-avg-score');
    const riskEl = document.getElementById('health-risk');
    if (latEl) { latEl.textContent = avgLat !== null ? `${avgLat}ms` : '-- ms'; latEl.className = `health-badge ${latClass}`; }
    if (scoreEl) { scoreEl.textContent = avgScore !== null ? `${avgScore}/5` : '-- / 5'; }
    if (riskEl) { riskEl.textContent = riskLevel; riskEl.className = `health-badge ${riskClass}`; }
}

function exportResults() {
    const submitted = Object.values(studentsMap).filter(s => s.score !== undefined);
    if (!submitted.length) { showToast('No results to export yet.', 'warning'); return; }
    const header = 'Rank,Name,Roll No,Room,Score,Total,Percent,Grade,Warnings,Risk,Submitted At';
    const rows = submitted
        .sort((a,b) => b.score - a.score)
        .map((s, i) => {
            const pct = Math.round((s.score / s.totalQuestions) * 100);
            const { grade } = getGrade(s.score, s.totalQuestions);
            const risk = getRisk(s).label;
            const submittedAt = s.submittedAt ? new Date(s.submittedAt).toLocaleTimeString() : 'N/A';
            return `${i+1},${s.name},${s.rollNo},${s.examRoom},${s.score},${s.totalQuestions},${pct}%,${grade},${s.warnings},${risk},${submittedAt}`;
        });
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `exam-results-${Date.now()}.csv`;
    a.click(); URL.revokeObjectURL(url);
    showToast('Results exported!', 'success');
}

// =====================================================
// Actions
// =====================================================
function warnStudent(id) {
    socket.emit('admin:warn_student', { targetId: id });
    showToast('Warning sent to student', 'warning');
}

function removeStudent(id) {
    if (!confirm('Remove this student from the exam?')) return;
    socket.emit('admin:remove_student', { targetId: id });
    if (studentsMap[id]) studentsMap[id].status = 'removed';
    renderStudentGrid();
}

function sendAnnouncement() {
    const msg = document.getElementById('announcementText').value.trim();
    if (!msg) return alert('Please type an announcement.');
    socket.emit('admin:announcement', { message: msg });
    document.getElementById('announcementText').value = '';
    showToast('Announcement broadcast!', 'success');
}

socket.on('admin:announcement_sent', (a) => {
    addActivity('announcement', '📢', a.from, a.message, 'ALL');
});

function notifyStudent() {
    const targetId = document.getElementById('notifyTarget').value;
    const message = document.getElementById('notifyMessage').value.trim();
    if (!message) return alert('Enter a message.');
    socket.emit('admin:notify_student', { targetId, message });
    document.getElementById('notifyMessage').value = '';
    showToast('Notification sent!', 'info');
}

socket.on('admin:notification_sent', (n) => {
    addActivity('notification', '💬', n.from, n.message, n.targetId === 'all' ? 'ALL' : n.targetId);
});

function rebuildNotifyDropdown() {
    const sel = document.getElementById('notifyTarget');
    const cur = sel.value;
    sel.innerHTML = '<option value="all">All Students</option>';
    Object.values(studentsMap).filter(s => !['disconnected','removed'].includes(s.status)).forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `${s.name} (${s.rollNo})`;
        sel.appendChild(opt);
    });
    sel.value = cur;
}

// =====================================================
// Chat
// =====================================================
socket.on('chat:message', (msg) => appendChat(msg));

function appendChat(msg) {
    const box = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.className = `chat-msg ${msg.role}`;
    div.innerHTML = `<div class="chat-sender">${msg.sender} · ${msg.role}</div>${msg.message}<div class="chat-time">${new Date(msg.timestamp).toLocaleTimeString()}</div>`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function sendChat() {
    const input = document.getElementById('chat-input');
    const msg = input.value.trim();
    if (!msg) return;
    socket.emit('chat:message', { sender: adminName, role: 'admin', message: msg });
    input.value = '';
}

function chatKeyPress(e) {
    if (e.key === 'Enter') sendChat();
}

// =====================================================
// Modal
// =====================================================
function openModal(id) {
    const s = studentsMap[id];
    if (!s) return;
    document.getElementById('modal-content').innerHTML = `
        <h2 style="margin-bottom:16px">🧑 ${s.name}</h2>
        <table style="width:100%;border-collapse:collapse;font-size:.88rem;">
            ${[['Roll No', s.rollNo],['Exam Room', s.examRoom],['Status', statusLabel(s.status)],
               ['Warnings', s.warnings],['Latency', `${s.latency || 0}ms`],
               ['Device OS', s.deviceInfo?.userAgent ? s.deviceInfo.userAgent.split(')')[0].split('(')[1] : 'Unknown'],
               ['Screen', s.deviceInfo?.screen || 'Unknown'],
               ['Joined', new Date(s.joinedAt).toLocaleTimeString()]
              ].map(([k,v]) => `<tr><td style="padding:8px 0;color:var(--muted);width:45%">${k}</td><td style="padding:8px 0;font-weight:600">${v}</td></tr>`).join('')}
        </table>
        <div style="display:flex;gap:10px;margin-top:20px">
            <button onclick="warnStudent('${id}');closeModal()" class="btn-announce">⚠ Warn</button>
            <button onclick="removeStudent('${id}');closeModal()" style="flex:1;padding:10px;background:rgba(239,68,68,.15);color:var(--red);border:1px solid var(--red);border-radius:8px;cursor:pointer;font-weight:600;">🚫 Remove</button>
        </div>`;
    document.getElementById('student-modal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('student-modal').classList.add('hidden');
}

// =====================================================
// Tabs
// =====================================================
function switchTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');
    document.getElementById(`panel-${tab}`).classList.add('active');
}

// =====================================================
// Toast
// =====================================================
function showToast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), 4000);
}
