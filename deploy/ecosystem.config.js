// Configuração do PM2: mantém o portal ligado e reinicia se ele cair ou se a VPS reiniciar.
// As configurações (.env) são lidas pelo próprio src/server.js.
const path = require('path');

module.exports = {
  apps: [{
    name: 'mosaico',
    script: 'src/server.js',
    cwd: path.join(__dirname, '..'),
    exec_mode: 'fork',
    max_memory_restart: '400M',
    time: true
  }]
};
