// Critical hero sizing and pre-paint scroll reset for the homepage.
export const heroCriticalCss = `
.sac-hero-root{background:#0b0a09}
.sh-track{position:relative;height:100vh;height:100svh}
.sh-hero{position:relative;height:100vh;height:100svh;overflow:hidden;background:#0b0a09}
`;

export const heroScrollResetScript = `(function(){
  if(location.pathname!=="/")return;
  history.scrollRestoration="manual";
  try{
    for(var i=sessionStorage.length-1;i>=0;i--){
      var key=sessionStorage.key(i);
      if(key&&key.indexOf("tsr-scroll-restoration")===0)sessionStorage.removeItem(key);
    }
  }catch(error){
    console.error("Could not clear saved homepage scroll position.",error);
  }
  var interacted=false,timers=[],frames=[];
  var removeListeners=function(){
    ["wheel","touchstart","pointerdown","keydown"].forEach(function(type){window.removeEventListener(type,onInteraction)});
    window.removeEventListener("pageshow",onRestore);
    window.removeEventListener("load",onRestore);
  };
  var clearResets=function(){
    timers.forEach(function(timer){window.clearTimeout(timer)});
    frames.forEach(function(frame){window.cancelAnimationFrame(frame)});
    timers=[];frames=[];
  };
  var onInteraction=function(){
    interacted=true;
    clearResets();
    removeListeners();
  };
  var reset=function(){
    if(interacted)return;
    var root=document.documentElement;
    var previous=root.style.getPropertyValue("scroll-behavior");
    var priority=root.style.getPropertyPriority("scroll-behavior");
    root.style.setProperty("scroll-behavior","auto","important");
    window.scrollTo(0,0);
    if(previous)root.style.setProperty("scroll-behavior",previous,priority);
    else root.style.removeProperty("scroll-behavior");
  };
  var onRestore=function(){
    if(interacted)return;
    clearResets();
    reset();
    frames.push(window.requestAnimationFrame(reset));
    [0,120,400,1000,2500].forEach(function(delay){
      timers.push(window.setTimeout(function(){
        reset();
        if(delay===2500)removeListeners();
      },delay));
    });
  };
  ["wheel","touchstart","pointerdown","keydown"].forEach(function(type){
    window.addEventListener(type,onInteraction,{passive:true});
  });
  window.addEventListener("pageshow",onRestore);
  window.addEventListener("load",onRestore);
  onRestore();
})();`;
