// Pip's own colours never change with the theme: the owl reads the same on light and dark.
export const PIP = {
  backdrop: '#B4A8CC',
  feather: '#8A5E40',
  wing: '#6E4A32',
  tuft: '#5E3F2C',
  face: '#EAD4B5',
  belly: '#F3E6D2',
  eye: '#F2B544',
  pupil: '#241D30',
  beak: '#E59A3C',
} as const;

// The theme's colours (light and dark) are Uniwind tokens in global.css: screens use classes such as bg-background
// and text-primary, and read a token in code with useCSSVariable('--color-<name>') where a prop takes no class.
