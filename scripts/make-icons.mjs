// Draws the app icon and writes every size. Run with: npm run icons
import sharp from "sharp";

const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0b0c0e"/>
  <g fill="#ff7a1a">
    <rect x="96" y="238" width="320" height="36" rx="10"/>
    <rect x="146" y="152" width="48" height="208" rx="14"/>
    <rect x="318" y="152" width="48" height="208" rx="14"/>
    <rect x="106" y="192" width="30" height="128" rx="10"/>
    <rect x="376" y="192" width="30" height="128" rx="10"/>
  </g>
</svg>`);

const sizes = {
  "public/icons/icon-192.png": 192,
  "public/icons/icon-512.png": 512,
  "app/apple-icon.png": 180,
  "app/icon.png": 48,
};
await Promise.all(
  Object.entries(sizes).map(([file, size]) => sharp(svg, { density: 300 }).resize(size).png().toFile(file)),
);
