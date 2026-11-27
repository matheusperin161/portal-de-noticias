// As seis editorias do Mosaico+, com o desenho de cada ícone (caixa de 24×24).
const ICONS = {
  leaf: '<path d="M5 19C5 10 11 5 19 5C19 13 14 19 5 19Z M5 19L13 11"/>',
  wheat: '<path d="M12 22V6 M12 10C9 10 8 8 8 6C11 6 12 8 12 10Z M12 10C15 10 16 8 16 6C13 6 12 8 12 10Z M12 15C9 15 8 13 8 11C11 11 12 13 12 15Z M12 15C15 15 16 13 16 11C13 11 12 13 12 15Z M12 6V2.5"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5L16 10.4L14.5 15H9.5L8 10.4Z M12 3V7.5 M16 10.4L20.5 9 M14.5 15L17 19 M9.5 15L7 19 M8 10.4L3.5 9"/>',
  scale: '<path d="M12 4V20 M8 20H16 M5 7H19 M5 7L2.5 13H7.5Z M19 7L16.5 13H21.5Z"/>',
  hanger: '<path d="M9.8 6A2.2 2.2 0 1 1 12 8.2V9.5L21 16.5C21.6 17 21.3 18 20.5 18H3.5C2.7 18 2.4 17 3 16.5L12 9.5"/>',
  star: '<path d="M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.3L6.4 20.2L7.5 14L3 9.6L9.2 8.7Z"/>'
};

const EDITORIAS = [
  { slug: 'meio-ambiente', name: 'Meio ambiente', icon: 'leaf', tone: 'wine', desc: 'Preservação, clima, biodiversidade e as questões ambientais do Oeste catarinense.' },
  { slug: 'rural', name: 'Rural', icon: 'wheat', tone: 'green', desc: 'Agro, agricultura familiar, cooperativas e a vida no campo.' },
  { slug: 'esporte', name: 'Esporte', icon: 'ball', tone: 'wine', desc: 'Futebol, esporte amador, atletas da região e esporte como inclusão.' },
  { slug: 'politica', name: 'Política', icon: 'scale', tone: 'green', desc: 'Decisões do poder público, leis e o impacto delas na vida das pessoas.' },
  { slug: 'moda', name: 'Moda', icon: 'hanger', tone: 'wine', desc: 'Tendências, consumo consciente, produção local e estilo.' },
  { slug: 'cultura', name: 'Cultura', icon: 'star', tone: 'green', desc: 'Arte, música, cinema, eventos e as tradições da região.' }
];

const bySlug = slug => EDITORIAS.find(e => e.slug === slug);

function icon(name, cls = 'ico') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

module.exports = { EDITORIAS, ICONS, bySlug, icon };
