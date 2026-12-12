/** Choose the text color with the higher WCAG contrast on an opaque hex color. */
export function getContrastTextColor(background: string): '#111827' | '#FFFFFF' {
  const hex = background.replace(/^#/, '');
  const normalized = hex.length === 3
    ? hex.split('').map(char => char + char).join('')
    : hex;

  if (!/^[\da-f]{6}$/i.test(normalized)) return '#FFFFFF';

  const channels = [0, 2, 4].map(offset => {
    const channel = parseInt(normalized.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  const darkLuminance = 0.009189219295824108; // #111827
  const darkContrast = (luminance + 0.05) / (darkLuminance + 0.05);
  const whiteContrast = 1.05 / (luminance + 0.05);

  return darkContrast >= whiteContrast ? '#111827' : '#FFFFFF';
}
