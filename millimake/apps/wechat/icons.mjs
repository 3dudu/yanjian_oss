// 工具图标：描边 SVG 做成遮罩，颜色跟随文字，深浅色共用一份
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  undo: '<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11H9"/>',
  export: '<path d="M12 15V3M8 6.5L12 3l4 3.5M8 10H6v11h12V10h-2"/>',
  measure: '<rect x="2" y="7.5" width="20" height="9" rx="1.5"/><path d="M6 7.5V11M10 7.5V12M14 7.5V11M18 7.5V12"/>',
  section: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4.8 19.2L19.2 4.8"/>',
  display: '<path d="M2 12c2.6-4.4 6-6.5 10-6.5s7.400 2.100 10 6.500c-2.600 4.400-6 6.500-10 6.500S4.600 16.400 2 12z"/><circle cx="12" cy="12" r="3"/>',
  drawings: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.500 8h7M8.500 11.500h7M8.500 15h4"/>',
  inspect: '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l2.800 2.800L16 9.500"/>',
  history: '<path d="M4.500 8.500A8.500 8.500 0 1112 20.500a8.500 8.500 0 01-8-5.600M4 4v4.800h4.800M12 7.500V12l3 2"/>',
  flip: '<path d="M4 8.500h15M15.500 5L19 8.500 15.500 12M20 15.500H5M8.500 12L5 15.500 8.500 19"/>',
  angle: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.700a2.600 2.600 0 115 .600c-.300 1.300-2.500 1.700-2.500 3.300M12 16.600v.400"/>',
  star: '<path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z"/>',
  starred: '<path fill="#000" d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  edit: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/>',
  trash: '<path d="M4 6.500h16M9 6.500V4h6v2.500M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6"/>',
  warn: '<path d="M12 4L2.500 20h19zM12 10v4.500M12 17v.300"/>',
};
export function iconCss() {
  const url = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`)}")`;
  return `.icon { display: block; flex: none; width: 24px; height: 24px; background: currentColor; -webkit-mask-size: 100% 100%; mask-size: 100% 100%; }\n${Object.entries(ICONS).map(([k, v]) => `.i-${k} { -webkit-mask-image: ${url(v)}; mask-image: ${url(v)}; }`).join("\n")}\n`;
}
