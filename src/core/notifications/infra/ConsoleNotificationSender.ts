import {
  NotificationDelivery,
  NotificationMessage,
  NotificationSender,
} from "../application/contracts/NotificationSender";

export class ConsoleNotificationSender implements NotificationSender {
  async send(message: NotificationMessage): Promise<NotificationDelivery> {
    console.info("notification", message);
    return { businessSent: true, clientSent: true };
  }
}