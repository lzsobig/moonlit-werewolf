const nav = document.querySelector('.nav-shell');
const menuToggle = document.querySelector('.menu-toggle');
const siteNav = document.querySelector('.site-nav');
const cursorGlow = document.querySelector('.cursor-glow');

const updateNav = () => nav.classList.toggle('scrolled', window.scrollY > 36);
updateNav();
window.addEventListener('scroll', updateNav, { passive: true });

menuToggle.addEventListener('click', () => {
  const isOpen = siteNav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(isOpen));
});

siteNav.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    siteNav.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  });
});

if (window.matchMedia('(pointer: fine)').matches) {
  window.addEventListener('pointermove', (event) => {
    cursorGlow.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
  });
}

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.14 });

document.querySelectorAll('.reveal').forEach((element) => revealObserver.observe(element));

const roleCards = document.querySelectorAll('.role-card');
roleCards.forEach((card) => {
  const activate = () => {
    roleCards.forEach((item) => item.classList.toggle('active', item === card));
  };
  card.addEventListener('click', activate);
  card.addEventListener('focus', activate);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  });
});

const oracle = document.querySelector('.oracle');
document.querySelectorAll('.token').forEach((token) => {
  token.addEventListener('click', () => {
    document.querySelectorAll('.token').forEach((item) => item.classList.toggle('selected', item === token));
    oracle.textContent = token.dataset.message;
  });
});
