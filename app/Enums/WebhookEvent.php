<?php

namespace App\Enums;

/** Events sent to outside systems (the mobile app's server, automations). */
enum WebhookEvent: string
{
    case RateReceived = 'rate.received';
    case OrderCreated = 'order.created';
    case PurchasePlanConfirmed = 'purchase_plan.confirmed';
    case PurchasePlanSent = 'purchase_plan.sent';
    case OrdersAssigned = 'orders.assigned';
    case OrdersSent = 'orders.sent';
    case VehicleAssigned = 'vehicle.assigned';
    case PickupCollected = 'pickup.collected';
    case DeliveryStarted = 'delivery.started';
    case DeliveryCompleted = 'delivery.completed';
    case DeliveryPartial = 'delivery.partial';
    case DeliveryFailed = 'delivery.failed';
    case PaymentCollected = 'payment.collected';
    case StockReturned = 'stock.returned';
    case Test = 'webhook.test';

    public function label(): string
    {
        return match ($this) {
            self::RateReceived => 'New vendor rate received',
            self::OrderCreated => 'New customer order created',
            self::PurchasePlanConfirmed => 'Purchase plan confirmed',
            self::PurchasePlanSent => 'Purchase plan sent to drivers',
            self::OrdersAssigned => 'Orders assigned to a driver',
            self::OrdersSent => 'Orders sent to drivers',
            self::VehicleAssigned => 'Vehicle assigned to a driver',
            self::PickupCollected => 'Poultry collected from a vendor',
            self::DeliveryStarted => 'Delivery on the way',
            self::DeliveryCompleted => 'Delivery completed',
            self::DeliveryPartial => 'Partial delivery completed',
            self::DeliveryFailed => 'Delivery failed',
            self::PaymentCollected => 'Payment collected',
            self::StockReturned => 'Stock returned to the warehouse',
            self::Test => 'Test event',
        };
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
