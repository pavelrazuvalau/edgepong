import './display.css';

// Plain DOM on purpose: the scoreboard bundle must stay free of React, router and i18n.
const root = document.getElementById('display');
if (!root) throw new Error('#display element missing');
root.textContent = 'Scoreboard — not connected';
