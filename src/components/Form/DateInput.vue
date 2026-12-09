<script setup>
import DatePicker from './DatePicker.vue';

// App-wide date field. The model value is the API's `d.m.Y` (e.g. 15.07.2026)
// so pages read/write dates in one format end-to-end — no per-page conversion.
// It is the DatePicker (dd.mm.yyyy text field with its own calendar), so every
// computer shows and takes the same dd.mm.yyyy, whatever the browser's locale
// (a native <input type="date"> showed mm/dd/yyyy on some machines).
defineOptions({ inheritAttrs: false });

defineProps({
    modelValue: { type: [String, null], default: '' }, // d.m.Y
    label: { type: String, default: '' },
    error: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue']);
</script>

<template>
    <DatePicker
        v-bind="$attrs"
        :model-value="modelValue"
        :label="label"
        :error="error"
        @update:model-value="emit('update:modelValue', $event)"
    />
</template>
