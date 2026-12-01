import { sendEmail } from "./email.service";
import { escapeHtml } from "../utils/escape-html";
import { Booking } from "../types/booking";

function money(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export async function notifyBookingCompleted(booking: Booking): Promise<void> {
  const period = `${booking.startDate} to ${booking.endDate}`;

  const textSummary = [
    `Equipment: ${booking.equipmentName}`,
    `Rental period: ${period}`,
    `Quantity: ${booking.quantity}`,
    `Total: ${money(booking.totalAmount)}`,
  ].join("\n");

  const htmlSummary = `<ul>
    <li>Equipment: ${escapeHtml(booking.equipmentName)}</li>
    <li>Rental period: ${period}</li>
    <li>Quantity: ${booking.quantity}</li>
    <li>Total: ${money(booking.totalAmount)}</li>
  </ul>`;

  const customerName = booking.customer.name || "there";
  const ownerName = booking.owner.name || "there";

  await Promise.all([
    sendEmail({
      to: booking.customer.email,
      subject: `Your rental is complete: ${booking.equipmentName}`,
      text: `Hi ${customerName},\n\nYour rental has been completed. Thank you for renting with us.\n\n${textSummary}\n`,
      html: `<p>Hi ${escapeHtml(customerName)},</p><p>Your rental has been completed. Thank you for renting with us.</p>${htmlSummary}`,
    }),
    sendEmail({
      to: booking.owner.email,
      subject: `Rental completed: ${booking.equipmentName}`,
      text: `Hi ${ownerName},\n\nThe rental below has been completed and your equipment is available again.\n\n${textSummary}\nCustomer: ${customerName} (${booking.customer.email})\n`,
      html: `<p>Hi ${escapeHtml(ownerName)},</p><p>The rental below has been completed and your equipment is available again.</p>${htmlSummary}<p>Customer: ${escapeHtml(customerName)} (${escapeHtml(booking.customer.email)})</p>`,
    }),
  ]);
}