<?php

namespace App\Enums;

enum WhatsAppMessageStatus: string
{
    /** A rate was read from the message and saved. */
    case Saved = 'saved';

    /** An order was read from the message and created. */
    case OrderCreated = 'order_created';

    /** We could not be sure what the sender meant; a person must look. */
    case NeedsReview = 'needs_review';

    /** The same message (or the same text again within minutes) - ignored. */
    case Duplicate = 'duplicate';

    /** The sender's number does not belong to any vendor or customer. */
    case UnknownVendor = 'unknown_vendor';

    /** The sender is a vendor or customer, but marked inactive. */
    case InactiveVendor = 'inactive_vendor';

    /** The text did not match the "RATE 520" format. */
    case InvalidFormat = 'invalid_format';

    /** Not a text message (image, voice note, ...). */
    case Unsupported = 'unsupported';

    /** Should a person look at this message? */
    public function needsAttention(): bool
    {
        return in_array($this, [self::NeedsReview, self::UnknownVendor, self::InvalidFormat, self::Unsupported], true);
    }
}
