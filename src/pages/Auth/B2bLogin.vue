<script setup>
import { onMounted, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import api from '../../helpers/api';

// Sign-in to the B2B app (b2b.astravel.com) with this CSRM account.
// The B2B app sends the browser here with redirect_uri, code_challenge,
// code_challenge_method=S256 and state. The router guard has already sent a
// signed-out user through /login (two-factor included) and back. We ask the
// API for a one-time code and send the browser back to the B2B app with it.
const route = useRoute();
const error = ref('');

onMounted(async () => {
    const { redirect_uri, code_challenge, code_challenge_method, state } = route.query;

    if (!redirect_uri || !code_challenge) {
        error.value = 'This sign-in link is incomplete. Please start again from the B2B app.';

        return;
    }

    try {
        const { data } = await api.post('/b2b/login-codes', {
            redirect_uri,
            code_challenge,
            code_challenge_method: code_challenge_method || 'S256',
            state: state || undefined,
        });

        window.location.replace(data.data.redirect_url);
    } catch (e) {
        error.value = e.response?.status === 403
            ? 'Your account can\'t use the B2B app. Ask an administrator if you need access.'
            : e.response?.status === 422
                ? (e.response.data?.message || 'This sign-in link is not valid. Please start again from the B2B app.')
                : 'Something went wrong. Please try again.';
    }
});
</script>

<template>
    <div class="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div class="w-full max-w-sm rounded-xl bg-white p-8 text-center shadow">
            <p class="text-lg font-semibold text-gray-800">AS Travel B2B</p>
            <template v-if="error">
                <p class="mt-4 text-sm text-red-700">{{ error }}</p>
                <RouterLink :to="{ name: 'home' }" class="mt-6 inline-block text-sm text-gray-600 hover:underline">Go to CSRM</RouterLink>
            </template>
            <p v-else class="mt-4 text-sm text-gray-600">Signing you in to the B2B app…</p>
        </div>
    </div>
</template>
