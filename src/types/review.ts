export interface Review {
  customerName: string;
  customerImage: string | null;
  rating: number;
  comment: string;
  createdAt: Date;
}