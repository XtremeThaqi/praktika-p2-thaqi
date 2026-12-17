<?php

return [

    /*
    | The public demonstration. It adds sign-in by role without a password and
    | switches off everything that could harm the shared demo. Leave it off
    | anywhere real customers order.
    */
    'enabled' => (bool) env('SOFRA_DEMO_MODE', false),

];
