<script setup>
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

// WhatsApp-style unread marker for a request's contact person: the WhatsApp
// logo plus a green count bubble, linking to the chat in the inbox.
// `whatsapp` is contact.whatsapp from the API ({ conversation_id, unread }).
const props = defineProps({
    whatsapp: { type: Object, default: null },
    // On cards show nothing when everything is read; on the request page keep the logo as a link.
    showWhenRead: { type: Boolean, default: false },
    phone: { type: String, default: '' },
});

const unread = computed(() => props.whatsapp?.unread ?? 0);
const to = computed(() => ({
    name: 'whatsappConversations.list',
    query: {
        conversation: props.whatsapp?.conversation_id,
        ...(props.phone ? { q: props.phone.replace(/\D/g, '') } : {}),
    },
}));
</script>

<template>
    <RouterLink
        v-if="whatsapp && (unread > 0 || showWhenRead)"
        :to="to"
        class="inline-flex shrink-0 items-center gap-1 rounded-full hover:opacity-80"
        :title="unread > 0 ? `${unread} unread WhatsApp ${unread === 1 ? 'message' : 'messages'}` : 'Open WhatsApp chat'"
        @click.stop
    >
        <svg class="h-4 w-4 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5.1 5.24-1.37A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.1.81.83-3.03-.2-.31A8.2 8.2 0 1 1 12.04 20.1Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.78.97-.14.16-.29.18-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.55 11 11 0 0 0 4.21 3.72c1.57.68 2.19.74 2.97.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.16-.47-.29Z" />
        </svg>
        <span
            v-if="unread > 0"
            class="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#25D366] px-1.5 text-[11px] font-bold leading-none text-white"
        >{{ unread > 99 ? '99+' : unread }}</span>
    </RouterLink>
</template>
