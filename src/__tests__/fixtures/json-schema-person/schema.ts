export type Address = {
  street_address?: string;
  city?: string;
  state?: string;
  country?: string;
}

export type Person = {
  first_name: string;
  last_name: string;
  birthday?: string;
  address?: Address;
}
