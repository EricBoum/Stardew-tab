<template>
  <ul v-if="props.list.length" class="quick-jump-list">
    <li
      v-for="(item, index) in props.list"
      :key="index"
      class="quick-item pointer"
      @click="jump(item)"
    >
      {{ item.title }}
    </li>
  </ul>
</template>

<script setup lang="ts">
interface Item {
  title: string
}

const props = defineProps<{
  list: Item[]
}>()
const emit = defineEmits<{
  (e: 'jump', item: Item): void
}>()

const jump = (item: Item) => {
  emit('jump', item)
}
</script>

<style lang="less" scoped>
.quick-jump-list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 3;
  width: 100%;
  max-height: calc(71vh - 78px);
  overflow-y: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 4px;
  list-style: none;
  box-sizing: border-box;
  background-color: #ffdf9f;
  border: 2px solid #723811;
  box-shadow: 0 4px 0 rgba(72, 27, 7, 0.25);
}

.quick-item {
  height: 40px;
  line-height: 40px;
  padding: 0 18px;
  font-size: 16px;
  font-weight: 400;
  color: #502a14;
  background-color: transparent;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    background-color: #f6bc60;
    color: #402109;
    box-shadow: inset 4px 0 0 #a65015;
  }
}
</style>
