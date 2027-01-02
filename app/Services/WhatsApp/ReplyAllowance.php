<?php

namespace App\Services\WhatsApp;

use App\Models\WhatsAppMessage;

/**
 * Keeps WhatsApp free.
 *
 * Meta never charges for messages people send to us. Our replies inside the
 * 24-hour window are free up to 1,000 a month for each number (Meta's pricing
 * since 1 October 2026) and cost money after that. The app stops replying a
 * little before the free ones run out, so no bill can come from it. Rates and
 * orders are still saved; only the "saved" reply is skipped until next month.
 */
class ReplyAllowance
{
    /** Replies Meta gives one number for free each month. */
    public const FREE_PER_MONTH = 1000;

    /** Where the app stops. Never above the free replies, whatever the setting says. */
    public function limit(): int
    {
        $limit = (int) config('services.whatsapp.monthly_reply_limit', 900);

        return max(0, min(self::FREE_PER_MONTH, $limit));
    }

    public function sentThisMonth(): int
    {
        return WhatsAppMessage::query()
            ->where('replied_at', '>=', now()->startOfMonth())
            ->count();
    }

    public function hasRoom(): bool
    {
        return $this->sentThisMonth() < $this->limit();
    }
}
