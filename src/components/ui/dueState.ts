/** Due status of a fixed expense or EMI (04-ui-design §4 DueStatus). */
export type DueState =
  | { kind: 'paid' }
  | { kind: 'due-in'; days: number }
  | { kind: 'due-today' }
  | { kind: 'overdue' }
  | { kind: 'paused' }
  | { kind: 'upcoming' };

export function dueLabel(state: DueState): string {
  switch (state.kind) {
    case 'paid':
      return 'Paid';
    case 'due-in':
      return state.days === 1 ? 'Due in 1 day' : `Due in ${state.days} days`;
    case 'due-today':
      return 'Due today';
    case 'overdue':
      return 'Overdue';
    case 'paused':
      return 'Paused';
    case 'upcoming':
      return 'Upcoming';
  }
}
