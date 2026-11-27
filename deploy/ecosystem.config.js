// Configuração do PM2: mantém o portal ligado e reinicia se ele cair ou se a VPS reiniciar.
module.exports = {
  apps: [{
    name: 'mosaico',
    script: 'src/server.js',
    cwd: __dirname + '/..',
    node_args: '--env-file=.env',
    instances: 1,
    max_memory_restart: '400M',
    time: true
  }]
};
