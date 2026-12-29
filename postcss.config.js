import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';

/** `dvh`, the height without the address bar, came with Chrome 108. Older ones get `vh`, or a long dialog could not be scrolled there. */
const olderHeight = {
  postcssPlugin: 'older-height',
  OnceExit(css) {
    css.walkDecls((d) => {
      if (d.value.includes('dvh')) d.cloneBefore({ value: d.value.replaceAll('dvh', 'vh') });
    });
  },
};

export default { plugins: [tailwindcss, autoprefixer, olderHeight] };
