import { Link } from '@inertiajs/react';
import { CalendarRange, Download, ListTree } from 'lucide-react';
import { DateNav, Page } from '@/components/app';
import { DaySheet } from '@/components/reports/day-sheet';
import type { DaySheetData } from '@/components/reports/day-sheet';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import {
    daily as detailsRoute,
    day as dayRoute,
    dayPdf,
} from '@/routes/reports';
import type { DateNavProps } from '@/types/app';

type Props = DateNavProps & { sheet: DaySheetData };

/** Day by day summary: one simple sheet per day, to read or download as a PDF. */
export default function DayReport({ sheet, ...nav }: Props) {
    const { date } = nav;

    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Day by day summary')}
            description={t(
                'What was bought, what each customer got, the expenses and the profit of one day.',
            )}
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button asChild className="h-11 rounded-xl font-semibold">
                        <a href={dayPdf.url({ query: { date } })} download>
                            <Download />
                            {t('Download PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a
                            href={dayPdf.url({ query: { date, month: 1 } })}
                            download
                        >
                            <CalendarRange />
                            {t('Whole month PDF')}
                        </a>
                    </Button>
                </div>
            }
        >
            <DateNav
                {...nav}
                allowFuture={false}
                href={(d) => dayRoute.url({ query: { date: d } })}
            />

            <DaySheet sheet={sheet} />

            <Button
                variant="ghost"
                asChild
                className="mx-auto h-11 rounded-xl font-semibold text-muted-foreground"
            >
                <Link href={detailsRoute.url({ query: { date } })}>
                    <ListTree />
                    {t('See full details of this day')}
                </Link>
            </Button>
        </Page>
    );
}

DayReport.layout = {
    breadcrumbs: [{ title: t('Day by day summary'), href: dayRoute() }],
};
