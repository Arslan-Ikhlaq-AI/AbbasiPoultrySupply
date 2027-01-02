<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    /*
    | WhatsApp Cloud API (Meta) - used to receive daily rates from vendors.
    | See the WhatsApp page in the app for setup steps.
    */
    // The four keys below are normally saved on the WhatsApp page (see WhatsAppSettings); these are the fallback.
    'whatsapp' => [
        // Any random string; paste the same value into Meta's webhook settings.
        'verify_token' => env('WHATSAPP_VERIFY_TOKEN'),
        // Meta App Secret; when set, every webhook request's signature is checked.
        'app_secret' => env('WHATSAPP_APP_SECRET'),
        // Optional: lets the app reply to vendors ("Rate saved ...").
        'access_token' => env('WHATSAPP_ACCESS_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        'graph_version' => env('WHATSAPP_GRAPH_VERSION', 'v23.0'),
        // Replies sent in one month before the app stops replying. Meta gives 1,000
        // free a month for each number; staying under it keeps WhatsApp free.
        'monthly_reply_limit' => env('WHATSAPP_MONTHLY_REPLY_LIMIT', 900),
        // Country code added to local numbers like 0300 1234567.
        'default_country_code' => env('WHATSAPP_DEFAULT_COUNTRY_CODE', '92'),
    ],

    /*
    | Our public website sends its orders and contact messages to /api/v1/website with this key.
    | Put the same value in the website's own .env (OFFICE_API_KEY).
    */
    'website' => [
        'key' => env('WEBSITE_API_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
