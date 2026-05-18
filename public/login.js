// =====================================================
// login.js — Login Page Socket Logic
// =====================================================

const socket = io();
let selectedRole = null;

// --- Connection Status ---
socket.on('connect', () => {
    const bar = document.getElementById('conn-status-bar');
    bar.className = 'conn-bar connected';
    document.getElementById('conn-label').textContent = '✓ Connected to ProctorAI Server';
});

socket.on('disconnect', () => {
    const bar = document.getElementById('conn-status-bar');
    bar.className = 'conn-bar disconnected';
    document.getElementById('conn-label').textContent = 'Disconnected from server...';
});

// --- Poll live stats every 5s ---
function fetchStats() {
    fetch('/api/status').then(r => r.json()).then(data => {
        document.getElementById('stat-students').textContent = `${data.connectedStudents} Students Online`;
        document.getElementById('stat-rooms').textContent = `${data.activeRooms} Active Rooms`;
    }).catch(() => {});
}
fetchStats();
setInterval(fetchStats, 5000);

// --- Role Selection ---
function selectRole(role) {
    selectedRole = role;
    document.getElementById('roleSelect').classList.add('hidden');
    if (role === 'admin') {
        document.getElementById('adminForm').classList.remove('hidden');
        document.getElementById('studentForm').classList.add('hidden');
    } else {
        document.getElementById('studentForm').classList.remove('hidden');
        document.getElementById('adminForm').classList.add('hidden');
    }
}

function goBack() {
    document.getElementById('roleSelect').classList.remove('hidden');
    document.getElementById('adminForm').classList.add('hidden');
    document.getElementById('studentForm').classList.add('hidden');
}

// --- Admin Login ---
function adminLogin() {
    const name = document.getElementById('adminName').value.trim();
    const code = document.getElementById('adminCode').value.trim();
    if (!name) return alert('Please enter your admin name.');
    if (code !== 'admin123') return alert('Invalid access code!');

    sessionStorage.setItem('role', 'admin');
    sessionStorage.setItem('adminName', name);
    window.location.href = '/admin.html';
}

// --- Student Login ---
function studentLogin() {
    const name = document.getElementById('studentName').value.trim();
    const rollNo = document.getElementById('studentRoll').value.trim();
    const examRoom = document.getElementById('examRoom').value;

    if (!name) return alert('Please enter your name.');
    if (!rollNo) return alert('Please enter your roll number.');
    if (!examRoom) return alert('Please select an exam room.');

    sessionStorage.setItem('role', 'student');
    sessionStorage.setItem('studentName', name);
    sessionStorage.setItem('studentRoll', rollNo);
    sessionStorage.setItem('examRoom', examRoom);
    window.location.href = '/student.html';
}

// Allow Enter key on forms
document.addEventListener('keypress', (e) => {
    if (e.key !== 'Enter') return;
    if (selectedRole === 'admin') adminLogin();
    else if (selectedRole === 'student') studentLogin();
});
