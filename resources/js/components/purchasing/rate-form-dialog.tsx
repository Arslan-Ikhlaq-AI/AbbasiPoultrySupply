import { Form, Link } from '@inertiajs/react';
import DailyRateController from '@/actions/App/Http/Controllers/DailyRateController';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { index as vendorsIndex } from '@/routes/vendors';
import type { VendorOption } from '@/types/purchasing';

export type RateFormValues = {
    vendor_id?: number;
    vendor_name?: string;
    rate?: number;
    quantity?: number | null;
    note?: string | null;
};

export function RateFormDialog({
    open,
    onOpenChange,
    vendors,
    date,
    initial,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    vendors: VendorOption[];
    date: string;
    /** When vendor_id is set the vendor is fixed (editing or "Enter rate" on a vendor). */
    initial: RateFormValues;
}) {
    const fixedVendor = initial.vendor_id !== undefined;
    const editing = initial.rate !== undefined;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>
                        {editing ? 'Update rate' : 'Enter rate'}
                    </DialogTitle>
                    <DialogDescription>
                        {fixedVendor && initial.vendor_name
                            ? `Live bird rate from ${initial.vendor_name}, in Rs per kg.`
                            : 'Live bird rate in Rs per kg. Saving again for the same vendor and day replaces the old rate.'}
                    </DialogDescription>
                </DialogHeader>

                {vendors.length === 0 && !fixedVendor ? (
                    <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                        Add a vendor first, then you can enter their rates.{' '}
                        <Link
                            href={vendorsIndex()}
                            className="font-semibold text-foreground underline underline-offset-4"
                        >
                            Go to vendors
                        </Link>
                    </div>
                ) : (
                    <Form
                        key={`${initial.vendor_id ?? 'any'}-${date}-${open}`}
                        {...DailyRateController.store.form()}
                        options={{ preserveScroll: true }}
                        onSuccess={() => onOpenChange(false)}
                        className="grid gap-4"
                    >
                        {({ processing, errors }) => (
                            <>
                                {fixedVendor ? (
                                    <input
                                        type="hidden"
                                        name="vendor_id"
                                        value={initial.vendor_id}
                                    />
                                ) : (
                                    <div className="grid gap-2">
                                        <Label htmlFor="rate-vendor">
                                            Vendor
                                        </Label>
                                        <Select name="vendor_id" required>
                                            <SelectTrigger
                                                id="rate-vendor"
                                                className="w-full"
                                            >
                                                <SelectValue placeholder="Choose a vendor" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {vendors.map((v) => (
                                                    <SelectItem
                                                        key={v.id}
                                                        value={String(v.id)}
                                                    >
                                                        {v.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <InputError
                                            message={errors.vendor_id}
                                        />
                                    </div>
                                )}

                                <div className="grid grid-cols-[1fr_auto] gap-3">
                                    <div className="grid gap-2">
                                        <Label htmlFor="rate-value">Rate</Label>
                                        <div className="relative">
                                            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                                                Rs
                                            </span>
                                            <Input
                                                id="rate-value"
                                                name="rate"
                                                type="number"
                                                inputMode="decimal"
                                                step="0.01"
                                                min="1"
                                                required
                                                autoFocus
                                                defaultValue={initial.rate}
                                                placeholder="520"
                                                className="h-11 [appearance:textfield] pr-12 pl-10 text-lg font-bold [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                            />
                                            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
                                                /kg
                                            </span>
                                        </div>
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="rate-date">Date</Label>
                                        <Input
                                            id="rate-date"
                                            name="rate_date"
                                            type="date"
                                            required
                                            defaultValue={date}
                                            className="h-11"
                                        />
                                    </div>
                                </div>
                                <InputError
                                    message={errors.rate ?? errors.rate_date}
                                    className="-mt-2"
                                />

                                <div className="grid gap-2">
                                    <Label htmlFor="rate-quantity">
                                        Birds available{' '}
                                        <span className="font-normal text-muted-foreground">
                                            (optional)
                                        </span>
                                    </Label>
                                    <Input
                                        id="rate-quantity"
                                        name="quantity"
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        step="1"
                                        defaultValue={initial.quantity ?? ''}
                                        placeholder="e.g. 1500"
                                    />
                                    <InputError message={errors.quantity} />
                                </div>

                                <div className="grid gap-2">
                                    <Label htmlFor="rate-note">
                                        Note{' '}
                                        <span className="font-normal text-muted-foreground">
                                            (optional)
                                        </span>
                                    </Label>
                                    <Input
                                        id="rate-note"
                                        name="note"
                                        maxLength={500}
                                        defaultValue={initial.note ?? ''}
                                        placeholder="e.g. Confirmed on call, birds ready by 4pm"
                                    />
                                    <InputError message={errors.note} />
                                </div>

                                <DialogFooter className="gap-2 pt-2">
                                    <DialogClose asChild>
                                        <Button variant="outline" type="button">
                                            Cancel
                                        </Button>
                                    </DialogClose>
                                    <Button type="submit" disabled={processing}>
                                        {processing && <Spinner />}
                                        Save rate
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
}
