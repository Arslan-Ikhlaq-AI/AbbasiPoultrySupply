{{ (float) $value === 0.0 ? '-' : $money(abs($value)) }}@if ($value < 0)<br><span class="small">{{ __('advance') }}</span>@endif
