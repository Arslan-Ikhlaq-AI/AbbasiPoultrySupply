import { Link } from '@inertiajs/react';
import {
    CalendarCheck,
    CheckCircle2,
    CircleOff,
    Pencil,
    Phone,
    Plus,
    Smartphone,
    Trash2,
    Truck,
    UserRound,
    Users,
    Weight,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import FleetController from '@/actions/App/Http/Controllers/FleetController';
import { EmptyState, FormDialog, Page, Pill } from '@/components/app';
import { Panel, PanelHeader } from '@/components/dashboard/panel';
import { DriverFormDialog } from '@/components/fleet/driver-form-dialog';
import { VehicleFormDialog } from '@/components/fleet/vehicle-form-dialog';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as fleetIndex } from '@/routes/fleet';
import type { Driver, Vehicle } from '@/types/app';

type Props = {
    drivers: Driver[];
    vehicles: Vehicle[];
};

export default function Fleet({ drivers, vehicles }: Props) {
    const [driverForm, setDriverForm] = useState<{
        open: boolean;
        driver: Driver | null;
    }>({ open: false, driver: null });
    const [vehicleForm, setVehicleForm] = useState<{
        open: boolean;
        vehicle: Vehicle | null;
    }>({ open: false, vehicle: null });
    const [deletingDriver, setDeletingDriver] = useState<Driver | null>(null);
    const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(
        null,
    );

    const activeDrivers = drivers.filter((d) => d.is_active).length;
    const activeVehicles = vehicles.filter((v) => v.is_active).length;

    return (
        <Page
            eyebrow={t('Deliver')}
            title={t('Drivers & vehicles')}
            description={t(
                "Everyone who drives for us and every vehicle we have. Choose who drives what on the Today's drivers page.",
            )}
            actions={
                <Button
                    variant="outline"
                    asChild
                    className="h-12 rounded-xl bg-card px-5 text-base font-semibold"
                >
                    <Link href={assignmentsIndex()}>
                        <CalendarCheck />
                        {t("Today's drivers")}
                    </Link>
                </Button>
            }
        >
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                {/* Drivers */}
                <Panel>
                    <PanelHeader
                        title={t('Drivers')}
                        description={
                            drivers.length === 0
                                ? t('No drivers yet')
                                : t(
                                      ':active_drivers working · :count in total',
                                      {
                                          active_drivers: activeDrivers,
                                          count: drivers.length,
                                      },
                                  )
                        }
                        action={
                            <AddButton
                                onClick={() =>
                                    setDriverForm({ open: true, driver: null })
                                }
                            >
                                {t('Add driver')}
                            </AddButton>
                        }
                    />
                    {drivers.length === 0 ? (
                        <EmptyState
                            icon={Users}
                            title={t('No drivers yet')}
                            description={t(
                                'Press "Add driver" to add the first person who drives for you.',
                            )}
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-4 divide-y border-t">
                            {drivers.map((driver) => (
                                <li
                                    key={driver.id}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-4 sm:px-6"
                                >
                                    <RowIcon
                                        icon={UserRound}
                                        active={driver.is_active}
                                    />
                                    <div
                                        className={cn(
                                            'min-w-0 flex-1 basis-44',
                                            !driver.is_active && 'opacity-60',
                                        )}
                                    >
                                        <p className="truncate font-bold">
                                            {driver.name}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground tabular-nums">
                                            <bdi dir="ltr">
                                                {driver.phone_display}
                                            </bdi>
                                            {driver.license_number &&
                                                ' · ' +
                                                    t(
                                                        'Licence :license_number',
                                                        {
                                                            license_number:
                                                                driver.license_number,
                                                        },
                                                    )}
                                        </p>
                                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                                            <ActivePill
                                                active={driver.is_active}
                                                on={t('Working')}
                                                off={t('Not working')}
                                            />
                                            {driver.has_login && (
                                                <Pill
                                                    tone="info"
                                                    icon={Smartphone}
                                                >
                                                    {t('Has app login')}
                                                </Pill>
                                            )}
                                        </div>
                                        {driver.notes && (
                                            <p className="mt-1.5 text-xs text-muted-foreground italic">
                                                {driver.notes}
                                            </p>
                                        )}
                                    </div>
                                    <div className="ms-auto flex items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            asChild
                                            className="size-11 rounded-xl"
                                        >
                                            <a
                                                href={`tel:+${driver.phone}`}
                                                aria-label={t('Call :name', {
                                                    name: driver.name,
                                                })}
                                                title={t('Call :name', {
                                                    name: driver.name,
                                                })}
                                            >
                                                <Phone />
                                            </a>
                                        </Button>
                                        <RowActions
                                            name={driver.name}
                                            onEdit={() =>
                                                setDriverForm({
                                                    open: true,
                                                    driver,
                                                })
                                            }
                                            onDelete={() =>
                                                setDeletingDriver(driver)
                                            }
                                        />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                {/* Vehicles */}
                <Panel>
                    <PanelHeader
                        title={t('Vehicles')}
                        description={
                            vehicles.length === 0
                                ? t('No vehicles yet')
                                : t(
                                      ':active_vehicles in use · :count in total',
                                      {
                                          active_vehicles: activeVehicles,
                                          count: vehicles.length,
                                      },
                                  )
                        }
                        action={
                            <AddButton
                                onClick={() =>
                                    setVehicleForm({
                                        open: true,
                                        vehicle: null,
                                    })
                                }
                            >
                                {t('Add vehicle')}
                            </AddButton>
                        }
                    />
                    {vehicles.length === 0 ? (
                        <EmptyState
                            icon={Truck}
                            title={t('No vehicles yet')}
                            description={t(
                                'Press "Add vehicle" to add your first truck or van.',
                            )}
                            className="m-4 sm:m-6"
                        />
                    ) : (
                        <ul className="mt-4 divide-y border-t">
                            {vehicles.map((vehicle) => (
                                <li
                                    key={vehicle.id}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-4 sm:px-6"
                                >
                                    <RowIcon
                                        icon={Truck}
                                        active={vehicle.is_active}
                                    />
                                    <div
                                        className={cn(
                                            'min-w-0 flex-1 basis-44',
                                            !vehicle.is_active && 'opacity-60',
                                        )}
                                    >
                                        <p className="flex flex-wrap items-center gap-2 font-bold">
                                            <span className="rounded-md border bg-muted px-2 py-0.5 text-sm tracking-wide tabular-nums">
                                                {vehicle.plate_number}
                                            </span>
                                            <span className="truncate">
                                                {vehicle.name}
                                            </span>
                                        </p>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                            <ActivePill
                                                active={vehicle.is_active}
                                                on={t('In use')}
                                                off={t('Not in use')}
                                            />
                                            {vehicle.capacity_kg !== null && (
                                                <Pill icon={Weight}>
                                                    {t(
                                                        'Carries :capacity_kg kg',
                                                        {
                                                            capacity_kg:
                                                                formatNumber(
                                                                    vehicle.capacity_kg,
                                                                ),
                                                        },
                                                    )}
                                                </Pill>
                                            )}
                                        </div>
                                        {vehicle.notes && (
                                            <p className="mt-1.5 text-xs text-muted-foreground italic">
                                                {vehicle.notes}
                                            </p>
                                        )}
                                    </div>
                                    <div className="ms-auto flex items-center gap-2">
                                        <RowActions
                                            name={vehicle.plate_number}
                                            onEdit={() =>
                                                setVehicleForm({
                                                    open: true,
                                                    vehicle,
                                                })
                                            }
                                            onDelete={() =>
                                                setDeletingVehicle(vehicle)
                                            }
                                        />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>

            <DriverFormDialog
                open={driverForm.open}
                onOpenChange={(open) => setDriverForm((f) => ({ ...f, open }))}
                driver={driverForm.driver}
            />

            <VehicleFormDialog
                open={vehicleForm.open}
                onOpenChange={(open) => setVehicleForm((f) => ({ ...f, open }))}
                vehicle={vehicleForm.vehicle}
            />

            <FormDialog
                open={deletingDriver !== null}
                onOpenChange={(open) => !open && setDeletingDriver(null)}
                title={t('Delete this driver?')}
                description={
                    deletingDriver
                        ? deletingDriver.has_login
                            ? t(
                                  ':name will be removed, and their app login too. A driver who has already worked cannot be deleted: untick "Working with us" instead.',
                                  { name: deletingDriver.name },
                              )
                            : t(
                                  ':name will be removed. A driver who has already worked cannot be deleted: untick "Working with us" instead.',
                                  { name: deletingDriver.name },
                              )
                        : ''
                }
                action={
                    deletingDriver
                        ? FleetController.destroyDriver.form(deletingDriver.id)
                        : null
                }
                submitLabel={t('Delete driver')}
                destructive
            />

            <FormDialog
                open={deletingVehicle !== null}
                onOpenChange={(open) => !open && setDeletingVehicle(null)}
                title={t('Delete this vehicle?')}
                description={
                    deletingVehicle
                        ? t(
                              ':plate_number (:name) will be removed. A vehicle that has already been out cannot be deleted: untick "In use" instead.',
                              {
                                  plate_number: deletingVehicle.plate_number,
                                  name: deletingVehicle.name,
                              },
                          )
                        : ''
                }
                action={
                    deletingVehicle
                        ? FleetController.destroyVehicle.form(
                              deletingVehicle.id,
                          )
                        : null
                }
                submitLabel={t('Delete vehicle')}
                destructive
            />
        </Page>
    );
}

function AddButton({
    onClick,
    children,
}: {
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <Button onClick={onClick} className="h-11 rounded-xl px-4 font-bold">
            <Plus />
            {children}
        </Button>
    );
}

function RowIcon({
    icon: Icon,
    active,
}: {
    icon: LucideIcon;
    active: boolean;
}) {
    return (
        <span
            className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-xl',
                active
                    ? 'bg-brand-orange/10 text-brand-orange'
                    : 'bg-muted text-muted-foreground',
            )}
        >
            <Icon className="size-5" aria-hidden="true" />
        </span>
    );
}

function ActivePill({
    active,
    on,
    off,
}: {
    active: boolean;
    on: string;
    off: string;
}) {
    return active ? (
        <Pill tone="good" icon={CheckCircle2}>
            {on}
        </Pill>
    ) : (
        <Pill tone="muted" icon={CircleOff}>
            {off}
        </Pill>
    );
}

function RowActions({
    name,
    onEdit,
    onDelete,
}: {
    name: string;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <>
            <Button
                variant="outline"
                onClick={onEdit}
                className="h-11 rounded-xl px-3 font-semibold"
                aria-label={t('Change :name', { name })}
            >
                <Pencil />
                {t('Change')}
            </Button>
            <Button
                variant="outline"
                size="icon"
                onClick={onDelete}
                className="size-11 rounded-xl text-destructive hover:text-destructive"
                aria-label={t('Delete :name', { name })}
                title={t('Delete')}
            >
                <Trash2 />
            </Button>
        </>
    );
}

Fleet.layout = {
    breadcrumbs: [{ title: t('Drivers & vehicles'), href: fleetIndex() }],
};
