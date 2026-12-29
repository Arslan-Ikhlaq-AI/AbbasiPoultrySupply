<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Money moved between our own accounts: cash put in the bank, or Easypaisa /
 * JazzCash money sent to the bank. A row with only one side is a correction:
 * somebody typed in what the account really has.
 *
 * Expenses now also say what they were paid from. Until now they counted as cash.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('money_transfers', function (Blueprint $table) {
            $table->id();
            $table->date('moved_on')->index();
            $table->string('from_account', 20)->nullable();
            $table->string('to_account', 20)->nullable();
            $table->decimal('amount', 14, 2);
            $table->string('reference', 100)->nullable();
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('expenses', function (Blueprint $table) {
            $table->string('method', 20)->default('cash')->after('paid_amount');
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            $table->dropColumn('method');
        });

        Schema::dropIfExists('money_transfers');
    }
};
