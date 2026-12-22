<?php

namespace App\Http\Controllers;

use App\Models\TopUp;
use App\Services\TopUps;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TopUpController extends Controller
{
    public function create(Request $request, TopUps $topUps): JsonResponse
    {
        $data = $request->validate([
            'package' => ['required', 'integer', Rule::in(TopUp::PACKAGES)],
            'requestId' => ['required', 'uuid'],
        ]);
        $payment = $topUps->create($request->user(), $data['package'], $data['requestId']);

        return response()->json($payment->details(), 201);
    }

    public function check(Request $request, TopUps $topUps, string $payment): JsonResponse
    {
        return response()->json($topUps->check($this->owned($request, $payment))->details());
    }

    public function demo(Request $request, TopUps $topUps, string $payment): JsonResponse
    {
        $row = $this->owned($request, $payment);
        abort_unless(config('services.yookassa.demo') && $row->simulation, 404);

        if ($request->isMethod('post')) {
            $request->validate(['success' => ['required', 'boolean']]);
            $row = $topUps->simulate($row, $request->boolean('success'));
        }

        return response()->json($row->details())->header('Cache-Control', 'no-store');
    }

    public function webhook(Request $request, TopUps $topUps): JsonResponse
    {
        $id = $request->input('object.id');
        if (is_string($id) && strlen($id) <= 100 && in_array($request->input('event'), ['payment.succeeded', 'payment.canceled'], true)) {
            $payment = TopUp::where('provider_id', $id)->first();
            if ($payment) {
                $topUps->check($payment);
            }
        }

        return response()->json(['received' => true]);
    }

    private function owned(Request $request, string $id): TopUp
    {
        return TopUp::where('user_id', $request->user()->id)->findOrFail($id);
    }
}
