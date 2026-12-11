/** "customers/data_request" or "CUSTOMERS_DATA_REQUEST" -> "CUSTOMERS_DATA_REQUEST". */
export function normalizeTopic(topic: string): string {
  return topic.toUpperCase().replace(/[/.]/g, "_");
}
