export function validateEventExpense(
  label: string,
  amount: string,
): string | null {
  const normalizedLabel = label.trim()
  const normalizedAmount = amount.trim()

  if (
    normalizedLabel.length === 0 ||
    normalizedLabel.length > 255
  ) {
    return 'Enter an expense description between 1 and 255 characters.'
  }

  if (
    !/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(
      normalizedAmount,
    )
  ) {
    return 'Enter a valid amount with no more than two decimal places.'
  }

  if (!/[1-9]/.test(normalizedAmount)) {
    return 'The expense amount must be greater than zero.'
  }

  return null
}