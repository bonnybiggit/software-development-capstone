import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSort } from '../src/domain/sorting.js';

const ascending = (first, second) => first - second;

test('returns a new empty array for empty input', () => {
  const items = [];
  const sorted = mergeSort(items, ascending);
  assert.deepEqual(sorted, []);
  assert.notStrictEqual(sorted, items);
});

test('returns a new array for a single item', () => {
  const items = [7];
  const sorted = mergeSort(items, ascending);
  assert.deepEqual(sorted, [7]);
  assert.notStrictEqual(sorted, items);
});

test('sorts numbers in ascending order', () => {
  assert.deepEqual(mergeSort([4, 1, 5, 2, 3], ascending), [1, 2, 3, 4, 5]);
});

test('sorts numbers in descending order', () => {
  const descending = (first, second) => second - first;
  assert.deepEqual(mergeSort([4, 1, 5, 2, 3], descending), [5, 4, 3, 2, 1]);
});

test('retains all duplicate values', () => {
  assert.deepEqual(mergeSort([3, 1, 3, 2, 1], ascending), [1, 1, 2, 3, 3]);
});

test('keeps equal items in their original order across both halves', () => {
  const items = [
    { name: 'Ada', price: 5 },
    { name: 'Bayo', price: 3 },
    { name: 'Chidi', price: 5 },
    { name: 'Dayo', price: 3 },
  ];
  const sorted = mergeSort(items, (first, second) => first.price - second.price);
  assert.deepEqual(sorted.map(({ name }) => name), ['Bayo', 'Dayo', 'Ada', 'Chidi']);
});

test('leaves the original array unchanged', () => {
  const items = Object.freeze([3, 1, 2]);
  const sorted = mergeSort(items, ascending);
  assert.deepEqual(sorted, [1, 2, 3]);
  assert.deepEqual(items, [3, 1, 2]);
  assert.notStrictEqual(sorted, items);
});

test('sorts event objects using a custom seat-count comparator', () => {
  const lagos = { title: 'Lagos Tech Meetup', seatsLeft: 3 };
  const abuja = { title: 'Abuja Jazz Night', seatsLeft: 10 };
  const ibadan = { title: 'Ibadan Book Fair', seatsLeft: 0 };
  const mostSeatsFirst = (first, second) => second.seatsLeft - first.seatsLeft;
  assert.deepEqual(mergeSort([lagos, abuja, ibadan], mostSeatsFirst), [abuja, lagos, ibadan]);
});
