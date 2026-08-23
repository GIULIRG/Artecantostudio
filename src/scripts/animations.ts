export function initAnimations() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const observerOptions = {
    root: null,
    rootMargin: '0px',
    threshold: 0.12,
  };

  const observer = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const element = entry.target as HTMLElement;
        
        if (prefersReducedMotion) {
          element.classList.remove('opacity-0', 'translate-y-4');
          element.classList.add('opacity-100', 'translate-y-0');
        } else {
          // Si es un grupo stagger
          if (element.classList.contains('animate-stagger-group')) {
            const children = Array.from(element.children) as HTMLElement[];
            children.forEach((child, index) => {
              setTimeout(() => {
                child.classList.remove('opacity-0', 'translate-y-4');
                child.classList.add('opacity-100', 'translate-y-0', 'transition-all', 'duration-700');
              }, index * 80); // Stagger delay de 80ms
            });
            // Marcamos el grupo como animado
            element.classList.remove('opacity-0');
            element.classList.add('opacity-100');
          } else {
            // Elemento individual
            element.classList.remove('opacity-0', 'translate-y-4');
            element.classList.add('opacity-100', 'translate-y-0', 'transition-all', 'duration-700');
          }
        }
        
        observer.unobserve(element);
      }
    });
  }, observerOptions);

  // Seleccionar elementos a animar
  const animatableElements = document.querySelectorAll('.animate-on-scroll');
  animatableElements.forEach(el => observer.observe(el));
  
  const staggerGroups = document.querySelectorAll('.animate-stagger-group');
  staggerGroups.forEach(el => {
    // Inicializamos el grupo oculto si no tiene reduce motion
    if(!prefersReducedMotion) {
       const children = Array.from(el.children) as HTMLElement[];
       children.forEach(child => {
           child.classList.add('opacity-0', 'translate-y-4');
       });
    }
    observer.observe(el)
  });
}
