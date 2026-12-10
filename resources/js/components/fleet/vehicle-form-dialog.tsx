import FleetController from '@/actions/App/Http/Controllers/FleetController';
import { Field, FormDialog } from '@/components/app';
import { ActiveToggle } from '@/components/fleet/active-toggle';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/lib/i18n';
import type { Vehicle } from '@/types/app';

/** Add a vehicle, or change one. */
export function VehicleFormDialog({
    open,
    onOpenChange,
    vehicle,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** null = new vehicle */
    vehicle: Vehicle | null;
}) {
    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={vehicle ? t('Change vehicle') : t('Add a vehicle')}
            description={
                vehicle
                    ? `${vehicle.name} · ${vehicle.plate_number}`
                    : t('A truck or van we deliver with.')
            }
            action={
                vehicle
                    ? FleetController.updateVehicle.form(vehicle.id)
                    : FleetController.storeVehicle.form()
            }
            submitLabel={vehicle ? t('Save') : t('Add vehicle')}
            formKey={vehicle?.id ?? 'new'}
        >
            {(errors) => (
                <>
                    <Field
                        label={t('Name')}
                        htmlFor="vehicle-name"
                        error={errors.name}
                    >
                        <Input
                            id="vehicle-name"
                            name="name"
                            required
                            autoFocus
                            defaultValue={vehicle?.name ?? ''}
                            placeholder={t('e.g. Shehzore 1')}
                            className="h-12"
                        />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                            label={t('Number plate')}
                            htmlFor="vehicle-plate"
                            error={errors.plate_number}
                        >
                            <Input
                                id="vehicle-plate"
                                name="plate_number"
                                required
                                autoCapitalize="characters"
                                defaultValue={vehicle?.plate_number ?? ''}
                                placeholder="LEA-1234"
                                className="h-12 text-lg font-bold tracking-wide uppercase placeholder:font-normal placeholder:tracking-normal"
                            />
                        </Field>
                        <Field
                            label={t('Can carry (kg)')}
                            htmlFor="vehicle-capacity"
                            error={errors.capacity_kg}
                            optional
                        >
                            <Input
                                id="vehicle-capacity"
                                name="capacity_kg"
                                type="number"
                                inputMode="numeric"
                                min="1"
                                step="1"
                                defaultValue={vehicle?.capacity_kg ?? ''}
                                placeholder="e.g. 3000"
                                className="h-12 [appearance:textfield] text-lg font-bold tabular-nums placeholder:font-normal [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                        </Field>
                    </div>

                    <Field
                        label={t('Notes')}
                        htmlFor="vehicle-notes"
                        error={errors.notes}
                        optional
                    >
                        <Textarea
                            id="vehicle-notes"
                            name="notes"
                            rows={2}
                            defaultValue={vehicle?.notes ?? ''}
                        />
                    </Field>

                    <ActiveToggle
                        id="vehicle-active"
                        defaultChecked={vehicle?.is_active ?? true}
                        label={t('In use')}
                        hint={t(
                            "Untick when this vehicle is sold or off the road. It will no longer show on Today's drivers.",
                        )}
                    />
                </>
            )}
        </FormDialog>
    );
}
