window.Figuren = (() => {
  const files = { dani:["Dani","dani"] };
  for (const dealer of window.HaendlerRundgang??[]) files[dealer.sprite]=[dealer.name,dealer.sprite];
  const images = new Map();
  const url = file => "assets/"+file+(file==="dani"?".webp":"-legetrick.svg");
  for (const [,file] of Object.values(files)) {
    if (images.has(file)) continue;
    const image = new Image();
    image.src = url(file);
    images.set(file,image);
  }
  function frame(actor) {
    const [,file,crop] = files[actor] ?? [];
    const image = images.get(file);
    if (!image?.complete || !image.naturalWidth) return null;
    const { naturalWidth, naturalHeight } = image;
    return {image,rect:crop ?? [0,0,naturalWidth,naturalHeight]};
  }
  function portrait(actor) {
    const canvas = document.createElement("canvas");
    canvas.width = 190;
    canvas.height = 195;
    canvas.setAttribute("aria-hidden","true");
    const paint = () => {
      const sprite = frame(actor);
      if (!sprite) return;
      const [, , width, height] = sprite.rect;
      const scale = Math.min(173/width,177/height);
      const w = width*scale;
      const h = height*scale;
      canvas.getContext("2d").drawImage(sprite.image,...sprite.rect,(190-w)/2,190-h,w,h);
    };
    const image = images.get(files[actor]?.[1]);
    if (image?.complete) paint();
    else image?.addEventListener("load",paint,{once:true});
    return canvas;
  }
  const name = actor => files[actor]?.[0] ?? "Gast";
  return { frame, portrait, name, url };
})();
