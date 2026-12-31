// Cortex-M4 Thumb-2. Model passed by value: low byte 'C', high byte threshold.
// The board must expose a blocking byte FIFO of 4096 row-major blue samples.
// Returns 1 for crack, 0 otherwise or -1 for invalid model ID or null port.
__attribute__((naked)) int predict(unsigned short model, volatile const unsigned char *fifo) {
    __asm__ volatile(
        "cbz r1, 2f\n"
        "uxtb r2, r0\n cmp r2, #67\n bne 2f\n"
        "lsrs r0, #8\n"
        "push {r4,r5,lr}\n"
        "movs r3, #0\n mov.w r2, #4096\n"
        // Shift in one byte. Zero padding makes the first three comparisons false.
        "1: ldrb r4, [r1]\n lsls r3, #8\n orrs r3, r4\n"
        "lsrs r5, r3, #24\n subs r5, r5, r4\n cmp r5, #44\n"
        "it gt\n subgt r0, #1\n subs r2, #1\n bne 1b\n"
        "lsrs r0, #31\n pop {r4,r5,pc}\n"
        "2: movs r0, #0\n mvns r0,r0\n bx lr\n");
}
