import { ArrowDownUp, ArrowRight, ArrowUpRight, Barcode, BookOpen, Bookmark, BookmarkPlus, Boxes, Calculator, CalendarDays, Camera, CameraOff, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, CircleAlert, CircleHelp, ClipboardCheck, Copy, Download, Eye, FilePlus2, FileText, Filter, Folder, GripVertical, Image, ImagePlus, Images, Info, LayoutGrid, Layers, Lightbulb, List, LoaderCircle, LogOut, Package, Paperclip, Plus, PlusCircle, Printer, QrCode, RefreshCw, RotateCcw, Save, Scale, ScanBarcode, Settings, ShieldCheck, Shirt, ShoppingCart, Sparkles, SquarePlus, Star, Tag, ToggleRight, Trash2, Type, Upload, Wallet, Zap, X, Search, Pencil } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = {
  add: Plus, add_box: SquarePlus, add_circle: PlusCircle, add_circle_outline: PlusCircle,
  add_photo_alternate: ImagePlus, add_shopping_cart: ShoppingCart, arrow_forward: ArrowRight,
  arrow_outward: ArrowUpRight, attach_file: Paperclip, auto_awesome: Sparkles, autorenew: RefreshCw,
  barcode_scanner: ScanBarcode, barcodemode: Barcode, bolt: Zap, bookmark: Bookmark,
  bookmark_add: BookmarkPlus, bookmark_border: Bookmark, calculate: Calculator, calendar_month: CalendarDays,
  category: Layers, check: Check, check_circle: CheckCircle2, checkroom: Shirt, chevron_left: ChevronLeft,
  chevron_right: ChevronRight, close: X, content_copy: Copy, delete: Trash2, delete_forever: Trash2,
  description: FileText, download: Download, drag_indicator: GripVertical, drive_file_move: Folder,
  edit: Pencil, edit_document: FileText, edit_note: FileText, error: CircleAlert, expand_more: ChevronDown,
  fact_check: ClipboardCheck, filter_alt: Filter, filter_list: Filter, folder: Folder, format_list_bulleted: List,
  grid_view: LayoutGrid, health_and_safety: ShieldCheck, image: Image, info: Info, inventory: Package,
  inventory_2: Package, layers: Layers, library_add: FilePlus2, library_books: BookOpen,
  lightbulb: Lightbulb, list: List, list_alt: List, logout: LogOut, notes: FileText, open_in_new: ArrowUpRight,
  payments: Wallet, pending_actions: ClipboardCheck, photo_camera: Camera, photo_library: Images,
  print: Printer, progress_activity: LoaderCircle, qr_code: QrCode, qr_code_2: QrCode,
  qr_code_scanner: ScanBarcode, receipt: FileText, receipt_long: FileText, refresh: RefreshCw,
  restart_alt: RotateCcw, save: Save, scale: Scale, search: Search, sell: Tag, settings_remote: Settings,
  shelves: Boxes, star: Star, subdirectory_arrow_right: ArrowRight, swap_vert: ArrowDownUp,
  sync: RefreshCw, table_rows: List, table_view: List, tag: Tag, text_fields: Type,
  tips_and_updates: Lightbulb, toggle_on: ToggleRight, touch_app: PlusCircle,
  unfold_less: ChevronsUpDown, unfold_more: ChevronsUpDown, upload: Upload, upload_file: Upload,
  verified_user: ShieldCheck, videocam_off: CameraOff, view_column: LayoutGrid,
  visibility: Eye, warning: CircleAlert, account_balance_wallet: Wallet, account_tree: Layers,
};

export type IconProps = {
  name: string;
  className?: string;
};

export const Icon = ({ name, className = "" }: IconProps) => {
  const Component = icons[name] || CircleHelp;
  return <Component aria-hidden="true" focusable="false" className={className} style={{ width: "1em", height: "1em", flexShrink: 0, display: "inline-block", verticalAlign: "middle" }} strokeWidth={1.7} />;
};
