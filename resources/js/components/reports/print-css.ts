/**
 * Print only the report: landscape paper, no sidebar or top bar, and the
 * light colours even when the screen is in dark mode. The sidebar and the
 * header live in the app layout, so they can only be reached with a rule.
 */
export const PRINT_CSS = `
@media print {
    @page { size: A4 landscape; margin: 10mm; }
    [data-slot="sidebar"],
    [data-slot="sidebar-inset"] > header,
    [data-sonner-toaster] { display: none !important; }
    [data-slot="sidebar-wrapper"],
    [data-slot="sidebar-inset"] { min-height: 0 !important; }
    :root, .dark {
        --background: #ffffff;
        --foreground: #0b1530;
        --card: #ffffff;
        --card-foreground: #0b1530;
        --muted: #edf0f6;
        --muted-foreground: #5a6479;
        --border: #e2e6ee;
        --input: #d3d9e4;
        --status-good-text: #006c10;
        --status-warning-text: #8a5a00;
        --status-critical-text: #b42318;
    }
}`;

/** For sheets that are tall and narrow: add after PRINT_CSS to print upright. */
export const PORTRAIT_CSS = '@media print { @page { size: A4 portrait; } }';
