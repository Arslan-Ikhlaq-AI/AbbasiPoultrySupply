import { Form } from '@inertiajs/react';
import VendorController from '@/actions/App/Http/Controllers/VendorController';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import type { Vendor } from '@/types/purchasing';

export function VendorFormDialog({
    vendor,
    open,
    onOpenChange,
}: {
    vendor: Vendor | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const action = vendor
        ? VendorController.update.form(vendor.id)
        : VendorController.store.form();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>
                        {vendor ? 'Edit vendor' : 'Add vendor'}
                    </DialogTitle>
                    <DialogDescription>
                        WhatsApp rate messages are matched to vendors by this
                        phone number.
                    </DialogDescription>
                </DialogHeader>

                <Form
                    key={vendor?.id ?? 'new'}
                    {...action}
                    options={{ preserveScroll: true }}
                    onSuccess={() => onOpenChange(false)}
                    className="grid gap-4"
                >
                    {({ processing, errors }) => (
                        <>
                            <div className="grid gap-2">
                                <Label htmlFor="vendor-name">Vendor name</Label>
                                <Input
                                    id="vendor-name"
                                    name="name"
                                    required
                                    autoFocus
                                    defaultValue={vendor?.name}
                                    placeholder="e.g. Green Valley Poultry Farm"
                                />
                                <InputError message={errors.name} />
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="grid gap-2">
                                    <Label htmlFor="vendor-phone">
                                        Phone / WhatsApp
                                    </Label>
                                    <Input
                                        id="vendor-phone"
                                        name="phone"
                                        type="tel"
                                        required
                                        inputMode="tel"
                                        defaultValue={vendor?.phone_display}
                                        placeholder="0300 1234567"
                                    />
                                    <InputError message={errors.phone} />
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="vendor-contact">
                                        Contact person
                                    </Label>
                                    <Input
                                        id="vendor-contact"
                                        name="contact_person"
                                        defaultValue={
                                            vendor?.contact_person ?? ''
                                        }
                                        placeholder="Optional"
                                    />
                                    <InputError
                                        message={errors.contact_person}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="vendor-location">
                                    Location
                                </Label>
                                <Input
                                    id="vendor-location"
                                    name="location"
                                    defaultValue={vendor?.location ?? ''}
                                    placeholder="Village, city or farm address"
                                />
                                <InputError message={errors.location} />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="vendor-notes">Notes</Label>
                                <Textarea
                                    id="vendor-notes"
                                    name="notes"
                                    rows={3}
                                    defaultValue={vendor?.notes ?? ''}
                                    placeholder="Payment terms, bird quality, best time to call…"
                                />
                                <InputError message={errors.notes} />
                            </div>

                            <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
                                <Checkbox
                                    id="vendor-active"
                                    name="is_active"
                                    value="1"
                                    defaultChecked={vendor?.is_active ?? true}
                                    className="mt-0.5"
                                />
                                <div className="grid gap-0.5">
                                    <Label htmlFor="vendor-active">
                                        Active
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        Active vendors appear on the daily rates
                                        page and can send rates on WhatsApp.
                                    </p>
                                </div>
                            </div>

                            <DialogFooter className="gap-2 pt-2">
                                <DialogClose asChild>
                                    <Button variant="outline" type="button">
                                        Cancel
                                    </Button>
                                </DialogClose>
                                <Button type="submit" disabled={processing}>
                                    {processing && <Spinner />}
                                    {vendor ? 'Save changes' : 'Add vendor'}
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </Form>
            </DialogContent>
        </Dialog>
    );
}
