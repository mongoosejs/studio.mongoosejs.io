// Shared behavior for the marketing pages: analytics events and footer account state.
(function() {
  const trackingQueue = window.mongooseStudioTrackingQueue = window.mongooseStudioTrackingQueue || [];

  const pageType = document.body.dataset.pageType;
  if (pageType) {
    trackingQueue.push({ type: 'setPageType', pageType });
  }

  function getScrollDepth() {
    const root = document.documentElement;
    const body = document.body;
    const scrollTop = window.scrollY || root.scrollTop || body.scrollTop || 0;
    const viewportHeight = window.innerHeight || root.clientHeight || 0;
    const scrollHeight = Math.max(
      body.scrollHeight,
      root.scrollHeight,
      body.offsetHeight,
      root.offsetHeight,
      body.clientHeight,
      root.clientHeight
    );

    if (scrollHeight <= viewportHeight) {
      return 100;
    }

    return Math.min(100, Math.round(((scrollTop + viewportHeight) / scrollHeight) * 100));
  }

  const pricingSection = document.querySelector('[data-track-pricing-section]');
  if (pricingSection && 'IntersectionObserver' in window) {
    const sectionId = pricingSection.id || 'pricing';
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          trackingQueue.push({
            type: 'trackCustomEvent',
            name: 'pricing_details_seen',
            properties: { sectionId, scrollDepthPercent: getScrollDepth() },
            options: { onceKey: `pricing_details_seen:${sectionId}` }
          });
          observer.disconnect();
          break;
        }
      }
    }, { threshold: [0.35] });

    observer.observe(pricingSection);
  }

  document.querySelectorAll('[data-track-buy-button]').forEach(button => {
    const plan = button.dataset.plan || button.textContent.trim();
    const payload = {
      plan,
      href: button.href,
      label: button.textContent.trim()
    };

    const trackHover = () => {
      trackingQueue.push({
        type: 'trackCustomEvent',
        name: 'buy_button_hover',
        properties: payload,
        options: { onceKey: `buy_button_hover:${plan}` }
      });
    };

    button.addEventListener('mouseenter', trackHover);
    button.addEventListener('focus', trackHover);
    button.addEventListener('click', () => {
      trackingQueue.push({
        type: 'trackCustomEvent',
        name: 'buy_button_click',
        properties: payload
      });
      trackingQueue.push({
        type: 'flush',
        options: { reason: 'buy_button_click' }
      });
    });
  });

  // Shared header (site-chrome.css): mobile menu toggle and active nav link.
  const scToggle = document.getElementById('scNavToggle');
  const scLinks = document.getElementById('scNavLinks');
  if (scToggle && scLinks) {
    const setOpen = open => {
      scLinks.classList.toggle('open', open);
      scToggle.setAttribute('aria-expanded', String(open));
    };
    scToggle.addEventListener('click', () => setOpen(!scLinks.classList.contains('open')));
    scLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    });

    const path = window.location.pathname;
    scLinks.querySelectorAll('a').forEach(a => {
      const href = a.getAttribute('href');
      if (href !== '/' && !href.startsWith('/#') && path.startsWith(href.replace(/\.html$/, ''))) {
        a.setAttribute('aria-current', 'page');
      }
    });
  }

  // Swap the footer "Log in" link for account links when the user is logged in.
  const API_BASE = window.location.hostname === 'localhost' ?
    'http://localhost:7777/.netlify/functions' :
    'https://mothership.mongoosestudio.app/.netlify/functions';
  const ACCESS_TOKEN_KEY = '_mongooseStudioAccessToken';
  const footerLoginLink = document.getElementById('footer-login-link');
  const footerAccountLink = document.getElementById('footer-account-link');
  const footerLogoutButton = document.getElementById('footer-logout-button');
  let token = null;
  try {
    token = window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch (err) {
    token = null;
  }
  if (!token || !footerLoginLink || !footerAccountLink || !footerLogoutButton) {
    return;
  }

  footerLogoutButton.addEventListener('click', () => {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.location.href = '/login.html';
  });

  fetch(API_BASE + '/getMyAccount', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authorization: token },
    body: '{}'
  })
    .then(res => res.ok ? res.json() : null)
    .then(data => {
      if (!data || !data.user) {
        return;
      }
      footerLoginLink.hidden = true;
      footerAccountLink.hidden = false;
      footerLogoutButton.hidden = false;
    })
    .catch(() => {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    });
})();
