<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Thrown when someone tries to do something the business rules do not allow
 * ("this order is already delivered"). The message is written for the user:
 * the web shows it as a toast, the API returns it with status 422.
 */
class BusinessRuleException extends RuntimeException {}
