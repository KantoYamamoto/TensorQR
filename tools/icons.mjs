import * as icons from "lucide";
import { writeFileSync, copyFileSync } from "node:fs";

const names = "Camera Image ScanQrCode QrCode Maximize2 Grid3x3 CircleHelp Plus X Download Link Share2 Check CheckCheck CircleCheck CircleX BookOpen CircleArrowRight CircleDot ChevronDown ChevronUp ChevronRight Lock KeyRound Trash2 Clipboard ClipboardCopy CirclePlus Boxes Upload Folder Input LayoutGrid Pencil Video Square CircleStop ArrowLeft ArrowRight CameraOff FileText Globe Info ExternalLink Copy Menu ImagePlus ScanLine RefreshCw Bookmark".split(" ");
const symbols = names.filter(n=>icons[n]).map(name => {
  const contents = icons[name].map(([tag, attr]) =>
    "<" + tag + " " + Object.entries(attr).map(([key, val])=>key+'="'+val+'"').join(" ") + "/>").join("");
  return '<symbol id="'+name+'" viewBox="0 0 24 24">'+contents+'</symbol>';
});
writeFileSync('docs/assets/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">\n'+symbols.join('\n')+'\n</svg>\n');
copyFileSync('node_modules/lucide/LICENSE', 'docs/vendor/lucide-LICENSE.txt');
