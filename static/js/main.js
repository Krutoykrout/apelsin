document.addEventListener("DOMContentLoaded", () => {

    // ===== Scroll Reveal =====
    const obs = new IntersectionObserver(entries => {
        entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    document.querySelectorAll('.reveal').forEach(el => obs.observe(el));

    // ===== Header Scroll =====
    const header = document.getElementById('header');
    window.addEventListener('scroll', () => {
        header.classList.toggle('scrolled', scrollY > 30);
    }, { passive: true });

    // ===== Mobile Nav =====
    const burger = document.getElementById('burger');
    const mobNav = document.getElementById('mobNav');
    const mobClose = document.getElementById('mobClose');

    function closeNav() {
        mobNav.classList.remove('open');
        document.body.style.overflow = '';
    }

    burger.addEventListener('click', () => {
        mobNav.classList.add('open');
        document.body.style.overflow = 'hidden';
    });
    mobClose.addEventListener('click', closeNav);

    mobNav.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', closeNav);
    });

    // ===== FAQ =====
    document.querySelectorAll('.faq-q').forEach(btn => {
        btn.addEventListener('click', () => {
            const item = btn.parentElement;
            const wasActive = item.classList.contains('active');
            document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('active'));
            if (!wasActive) item.classList.add('active');
        });
    });

    // ===== Smooth Scroll =====
    document.querySelectorAll('a[href^="#"]').forEach(a => {
        a.addEventListener('click', e => {
            const href = a.getAttribute('href');
            if (href === '#') return;
            e.preventDefault();
            const t = document.querySelector(href);
            if (t) window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 80, behavior: 'smooth' });
        });
    });

    // ===== Marquee (JS-driven, smooth hover deceleration) =====
    document.querySelectorAll('.marquee').forEach(marqueeEl => {
        const track = marqueeEl.querySelector('.marquee-track');
        if (!track) return;

        const isReverse = marqueeEl.classList.contains('marquee-reverse');
        const baseSpeed = isReverse ? 40 : 35; // seconds for full cycle
        const halfWidth = track.scrollWidth / 2;

        let position = 0;
        let currentSpeed = 1; // multiplier: 1 = normal, 0.5 = slow
        let targetSpeed = 1;
        let lastTimestamp = null;

        function animate(timestamp) {
            if (!lastTimestamp) lastTimestamp = timestamp;
            const delta = timestamp - lastTimestamp;
            lastTimestamp = timestamp;

            // Smoothly interpolate speed toward target
            const lerpFactor = 1 - Math.pow(0.003, delta / 16);
            currentSpeed += (targetSpeed - currentSpeed) * lerpFactor;

            // Calculate movement: pixels per ms
            const pxPerMs = halfWidth / (baseSpeed * 1000);
            const movement = pxPerMs * delta * currentSpeed;

            if (isReverse) {
                position += movement;
                if (position >= halfWidth) position -= halfWidth;
            } else {
                position -= movement;
                if (position <= -halfWidth) position += halfWidth;
            }

            track.style.transform = `translateX(${position}px)`;
            requestAnimationFrame(animate);
        }

        marqueeEl.addEventListener('mouseenter', () => { targetSpeed = 0.5; });
        marqueeEl.addEventListener('mouseleave', () => { targetSpeed = 1; });

        requestAnimationFrame(animate);
    });

    // ===== Cookie Banner =====
    const cookieBanner = document.getElementById('cookieBanner');
    const cookieAccept = document.getElementById('cookieAccept');

    if (cookieBanner && !localStorage.getItem('cookiesAccepted')) {
        setTimeout(() => {
            cookieBanner.classList.add('show');
        }, 1500);
    }

    if (cookieAccept) {
        cookieAccept.addEventListener('click', () => {
            localStorage.setItem('cookiesAccepted', 'true');
            cookieBanner.classList.remove('show');
            setTimeout(() => { cookieBanner.remove(); }, 500);
        });
    }
});
