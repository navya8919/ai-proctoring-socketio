// =====================================================
// AI Live Proctoring System - Socket.IO Server
// =====================================================

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' }
});

// Serve static files from /public
app.use(express.static(path.join(__dirname, 'public')));

// =====================================================
// In-Memory State
// =====================================================

const students = {};   // socketId -> { name, rollNo, examRoom, status, warnings, joinedAt }
const admins = {};     // socketId -> { name }
const examRooms = {};  // roomId -> { students: [], active: true }
const chatHistory = [];// global broadcast log

const questionBank = {
    'ROOM-A': [ // Computer Science
        { id: 'q1', text: 'Which protocol does Socket.IO primarily use for real-time communication?', options: { a: 'HTTP Long Polling', b: 'WebSocket', c: 'FTP', d: 'SMTP' }, correct: 'b' },
        { id: 'q2', text: 'What does the io.emit() method do in Socket.IO?', options: { a: 'Sends to one socket', b: 'Broadcasts to all connected clients', c: 'Closes the server', d: 'Creates a new room' }, correct: 'b' },
        { id: 'q3', text: 'Which Node.js module is used to create an HTTP server?', options: { a: 'fs', b: 'net', c: 'http', d: 'path' }, correct: 'c' },
        { id: 'q4', text: 'What event fires when a client disconnects from Socket.IO?', options: { a: 'close', b: 'end', c: 'disconnect', d: 'leave' }, correct: 'c' },
        { id: 'q5', text: 'In Express.js, app.use(express.static("public")) does what?', options: { a: 'Serves static files from the public folder', b: 'Creates a database connection', c: 'Compresses responses', d: 'Enables CORS' }, correct: 'a' }
    ],
    'ROOM-B': [ // Mathematics
        { id: 'q1', text: 'What is the derivative of x^2?', options: { a: 'x', b: '2x', c: 'x^2', d: '2' }, correct: 'b' },
        { id: 'q2', text: 'What is the value of Pi to two decimal places?', options: { a: '3.12', b: '3.14', c: '3.16', d: '3.18' }, correct: 'b' },
        { id: 'q3', text: 'Solve for x: 2x = 10', options: { a: '5', b: '20', c: '2', d: '8' }, correct: 'a' },
        { id: 'q4', text: 'What is the square root of 144?', options: { a: '10', b: '12', c: '14', d: '16' }, correct: 'b' },
        { id: 'q5', text: 'What is 7 multiplied by 8?', options: { a: '54', b: '56', c: '58', d: '64' }, correct: 'b' }
    ],
    'ROOM-C': [ // Physics
        { id: 'q1', text: 'What is the speed of light in a vacuum?', options: { a: '300,000 km/s', b: '150,000 km/s', c: '1,000 km/s', d: '3,000,000 km/s' }, correct: 'a' },
        { id: 'q2', text: 'Who formulated the laws of motion?', options: { a: 'Albert Einstein', b: 'Isaac Newton', c: 'Galileo Galilei', d: 'Nikola Tesla' }, correct: 'b' },
        { id: 'q3', text: 'What is the SI unit of force?', options: { a: 'Joule', b: 'Watt', c: 'Newton', d: 'Pascal' }, correct: 'c' },
        { id: 'q4', text: 'What force keeps planets in orbit around the sun?', options: { a: 'Magnetism', b: 'Friction', c: 'Gravity', d: 'Tension' }, correct: 'c' },
        { id: 'q5', text: 'What is the chemical symbol for water?', options: { a: 'H2O', b: 'CO2', c: 'O2', d: 'NaCl' }, correct: 'a' }
    ],
    'ROOM-D': [ // General Aptitude
        { id: 'q1', text: 'If A is taller than B, and B is taller than C, who is the tallest?', options: { a: 'A', b: 'B', c: 'C', d: 'Cannot be determined' }, correct: 'a' },
        { id: 'q2', text: 'Find the next number in the series: 2, 4, 8, 16, ?', options: { a: '24', b: '32', c: '64', d: '128' }, correct: 'b' },
        { id: 'q3', text: 'If 5 cats can catch 5 mice in 5 minutes, how long will it take 1 cat to catch 1 mouse?', options: { a: '1 minute', b: '5 minutes', c: '10 minutes', d: '25 minutes' }, correct: 'b' },
        { id: 'q4', text: 'What is a synonym for "happy"?', options: { a: 'Sad', b: 'Angry', c: 'Joyful', d: 'Tired' }, correct: 'c' },
        { id: 'q5', text: 'What is 15% of 200?', options: { a: '15', b: '30', c: '45', d: '60' }, correct: 'b' }
    ]
};

// =====================================================
// Socket.IO Connection Handler
// =====================================================

io.on('connection', (socket) => {
    console.log(`[CONNECT] Socket: ${socket.id}`);

    // --------------------------------------------------
    // STUDENT: Join Exam Room
    // --------------------------------------------------
    socket.on('student:join', ({ name, rollNo, examRoom, deviceInfo }) => {
        students[socket.id] = {
            id: socket.id,
            name,
            rollNo,
            examRoom,
            deviceInfo: deviceInfo || {},
            latency: 0,
            status: 'active',
            warnings: 0,
            joinedAt: new Date().toISOString(),
            pingStart: 0
        };

        // Join the Socket.IO room for this exam
        socket.join(examRoom);

        // Track room
        if (!examRooms[examRoom]) {
            examRooms[examRoom] = { students: [], active: true };
        }
        examRooms[examRoom].students.push(socket.id);

        console.log(`[STUDENT JOIN] ${name} (${rollNo}) → Room: ${examRoom}`);

        // Notify student: joined successfully
        const questionsForRoom = questionBank[examRoom] || questionBank['ROOM-A'];
        socket.emit('student:joined', {
            message: `Welcome ${name}! Connected to Exam Room: ${examRoom}`,
            questions: questionsForRoom.map(q => ({ id: q.id, text: q.text, options: q.options })),
            timestamp: new Date().toISOString()
        });

        // Notify ALL admins: new student joined
        io.to('admin-room').emit('admin:student_joined', {
            student: students[socket.id],
            totalStudents: Object.keys(students).length
        });

        // Broadcast to room: a peer joined
        socket.to(examRoom).emit('room:peer_joined', {
            name,
            rollNo,
            timestamp: new Date().toISOString()
        });
    });

    socket.on('student:pong', () => {
        const student = students[socket.id];
        if (student && student.pingStart) {
            student.latency = Date.now() - student.pingStart;
        }
    });

    // --------------------------------------------------
    // ADMIN: Join Admin Panel
    // --------------------------------------------------
    socket.on('admin:join', ({ name }) => {
        admins[socket.id] = { id: socket.id, name };
        socket.join('admin-room');

        console.log(`[ADMIN JOIN] ${name}`);

        // Send current system snapshot to this admin
        socket.emit('admin:snapshot', {
            students: Object.values(students),
            examRooms: Object.keys(examRooms),
            totalStudents: Object.keys(students).length,
            chatHistory
        });
    });

    // --------------------------------------------------
    // STUDENT: Activity Update (Tab switch, face lost, etc.)
    // --------------------------------------------------
    socket.on('student:activity', ({ type, detail }) => {
        const student = students[socket.id];
        if (!student) return;

        const activity = {
            studentId: socket.id,
            studentName: student.name,
            rollNo: student.rollNo,
            examRoom: student.examRoom,
            type,   // 'tab_switch' | 'face_lost' | 'multiple_faces' | 'noise_detected' | 'idle'
            detail,
            timestamp: new Date().toISOString()
        };

        // Increment warnings for suspicious activity
        const suspiciousTypes = ['tab_switch', 'face_lost', 'multiple_faces', 'copy_paste_attempt', 'fullscreen_exit'];
        if (suspiciousTypes.includes(type)) {
            student.warnings += 1;
            activity.warnings = student.warnings;

            // Auto-flag if warnings exceed threshold
            if (student.warnings >= 3) {
                student.status = 'flagged';
                socket.emit('student:warning', {
                    message: `⚠️ You have been flagged! Warnings: ${student.warnings}`,
                    warnings: student.warnings
                });
            }
        }

        // Push to admin room
        io.to('admin-room').emit('admin:activity_update', activity);

        console.log(`[ACTIVITY] ${student.name} → ${type}: ${detail}`);
    });

    // --------------------------------------------------
    // ADMIN: Send Notification to Student(s)
    // --------------------------------------------------
    socket.on('admin:notify_student', ({ targetId, message }) => {
        const admin = admins[socket.id];
        if (!admin) return;

        const notification = {
            from: admin.name,
            message,
            timestamp: new Date().toISOString()
        };

        if (targetId === 'all') {
            // Broadcast to every student
            io.emit('student:notification', notification);
            console.log(`[NOTIFY ALL] Admin ${admin.name}: ${message}`);
        } else {
            // Send to specific student
            io.to(targetId).emit('student:notification', notification);
            console.log(`[NOTIFY ${targetId}] Admin ${admin.name}: ${message}`);
        }

        // Echo back to all admins
        io.to('admin-room').emit('admin:notification_sent', {
            ...notification,
            targetId
        });
    });

    // --------------------------------------------------
    // ADMIN: Warn / Remove Student
    // --------------------------------------------------
    socket.on('admin:warn_student', ({ targetId }) => {
        const student = students[targetId];
        if (!student) return;
        student.warnings += 1;
        student.status = student.warnings >= 3 ? 'flagged' : student.status;

        io.to(targetId).emit('student:warning', {
            message: `⚠️ Warning from Proctor! Total warnings: ${student.warnings}`,
            warnings: student.warnings
        });

        io.to('admin-room').emit('admin:student_updated', {
            student: students[targetId]
        });
    });

    socket.on('admin:remove_student', ({ targetId }) => {
        const student = students[targetId];
        if (!student) return;
        student.status = 'removed';

        io.to(targetId).emit('student:removed', {
            message: '🚫 You have been removed from the exam by the proctor.'
        });

        io.to('admin-room').emit('admin:student_updated', {
            student: students[targetId]
        });
        console.log(`[REMOVED] ${student.name}`);
    });

    // --------------------------------------------------
    // GLOBAL CHAT (Admin ↔ Broadcast)
    // --------------------------------------------------
    socket.on('chat:message', ({ sender, role, message }) => {
        const chatMsg = {
            sender,
            role,   // 'admin' | 'student'
            message,
            timestamp: new Date().toISOString()
        };
        chatHistory.push(chatMsg);
        if (chatHistory.length > 100) chatHistory.shift();

        // Broadcast to all connected clients
        io.emit('chat:message', chatMsg);
        console.log(`[CHAT] [${role.toUpperCase()}] ${sender}: ${message}`);
    });

    // --------------------------------------------------
    // ADMIN: Broadcast Exam Announcement
    // --------------------------------------------------
    socket.on('admin:announcement', ({ message }) => {
        const admin = admins[socket.id];
        if (!admin) return;

        const announcement = {
            from: admin.name,
            message,
            timestamp: new Date().toISOString()
        };

        io.emit('exam:announcement', announcement);
        io.to('admin-room').emit('admin:announcement_sent', announcement);
        console.log(`[ANNOUNCEMENT] ${admin.name}: ${message}`);
    });

    // --------------------------------------------------
    // STUDENT: Submit Exam
    // --------------------------------------------------
    socket.on('student:submit_exam', ({ answers }) => {
        const student = students[socket.id];
        if (!student) return;

        // Grade the exam
        const questionsForRoom = questionBank[student.examRoom] || questionBank['ROOM-A'];
        let score = 0;
        if (answers) {
            answers.forEach(a => {
                const question = questionsForRoom.find(q => q.id === a.question);
                if (question && question.correct === a.answer) score++;
            });
        }

        student.status = 'submitted';
        student.submittedAt = new Date().toISOString();
        student.score = score;
        student.totalQuestions = 5;

        socket.emit('student:exam_submitted', {
            message: '✅ Exam submitted successfully!',
            submittedAt: student.submittedAt,
            score,
            total: 5
        });

        io.to('admin-room').emit('admin:exam_submitted', {
            student,
            score,
            total: 5
        });

        console.log(`[SUBMITTED] ${student.name} (${student.rollNo}) - Score: ${score}/5`);
    });

    // --------------------------------------------------
    // DISCONNECT
    // --------------------------------------------------
    socket.on('disconnect', () => {
        if (students[socket.id]) {
            const student = students[socket.id];
            student.status = 'disconnected';

            // Notify admins
            io.to('admin-room').emit('admin:student_disconnected', {
                student,
                totalStudents: Object.keys(students).filter(
                    id => students[id].status !== 'disconnected'
                ).length
            });

            // Remove from exam room tracking
            if (examRooms[student.examRoom]) {
                examRooms[student.examRoom].students =
                    examRooms[student.examRoom].students.filter(id => id !== socket.id);
            }

            console.log(`[DISCONNECT] Student: ${student.name}`);
            delete students[socket.id];

        } else if (admins[socket.id]) {
            console.log(`[DISCONNECT] Admin: ${admins[socket.id].name}`);
            delete admins[socket.id];
        }
    });
});

// =====================================================
// REST API: System Status
// =====================================================

app.get('/api/status', (req, res) => {
    res.json({
        status: 'online',
        connectedStudents: Object.keys(students).length,
        connectedAdmins: Object.keys(admins).length,
        activeRooms: Object.keys(examRooms).length,
        uptime: process.uptime()
    });
});

// =====================================================
// Start Server & Loops
// =====================================================

// Ping loop for latency tracking
setInterval(() => {
    for (const [id, student] of Object.entries(students)) {
        if (student.status !== 'disconnected' && student.status !== 'removed') {
            student.pingStart = Date.now();
            io.to(id).emit('server:ping');
        }
    }
    io.to('admin-room').emit('admin:latency_update', 
        Object.values(students).map(s => ({ id: s.id, latency: s.latency }))
    );
}, 5000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n🚀 AI Proctoring Server running at http://localhost:${PORT}`);
    console.log(`📋 Admin Panel : http://localhost:${PORT}/admin.html`);
    console.log(`🎓 Student Panel: http://localhost:${PORT}/student.html\n`);
});
