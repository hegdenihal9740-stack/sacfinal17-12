// Critical hero sizing and pre-paint scroll reset for the homepage.
export const heroCriticalCss = `
.sac-hero-root{background:#0b0a09}
.sh-track{position:relative;height:100vh;height:100svh}
.sh-hero{position:relative;height:100vh;height:100svh;overflow:hidden;background:#0b0a09}
`;

export const heroScrollResetScript = `(function(){try{if(location.pathname!=="/")return;history.scrollRestoration="manual";for(var i=sessionStorage.length-1;i>=0;i--){var k=sessionStorage.key(i);if(k&&k.indexOf("tsr-scroll-restoration")===0)sessionStorage.removeItem(k)}window.scrollTo(0,0)}catch(e){}})();`;
