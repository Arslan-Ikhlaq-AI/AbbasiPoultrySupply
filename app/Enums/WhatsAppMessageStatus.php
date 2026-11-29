<?php

namespace App\Enums;

enum WhatsAppMessageStatus: string
{
    /** A rate was read from the message and saved. */
    case Saved = 'saved';

    /** The sender's number does not belong to any vendor. */
    case UnknownVendor = 'unknown_vendor';

    /** The sender is a vendor, but marked inactive. */
    case InactiveVendor = 'inactive_vendor';

    /** The text did not match the "RATE 520" format. */
    case InvalidFormat = 'invalid_format';

    /** Not a text message (image, voice note, ...). */
    case Unsupported = 'unsupported';
}
