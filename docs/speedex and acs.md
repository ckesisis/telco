# ACS and Speedex voucher webservices

Carrier APIs for creating, printing, and cancelling a shipment voucher. This is the courier contract, not an application API.

Both carriers bill the sender. Cash on delivery is an amount in euros on the voucher. Dates are `YYYY-MM-DD` in the `Europe/Athens` timezone. Phones are Greek national numbers: strip spaces and a leading `+30`, `0030`, or `30`.

Success is not the HTTP status alone. ACS returns business errors inside HTTP 200. Speedex returns `returnCode` `1` for success.

---

## ACS

REST, one URL, one JSON body per call. The method name is `ACSAlias`.

|                       |                                                                                   |
| --------------------- | --------------------------------------------------------------------------------- |
| URL                   | `https://webservices.acscourier.net/ACSRestServices/api/ACSAutoRest`              |
| Method                | `POST`                                                                            |
| Header `Content-Type` | `application/json`                                                                |
| Header `AcsApiKey`    | API key issued by ACS                                                             |
| Rate limit            | 10 calls per second. Over the limit ACS returns HTTP `406`. Stay at or under 8/s. |
| Auth failure          | HTTP `403` when the API key is missing or invalid                                 |

### Credentials ACS must issue

| Field               | Sent as            |
| ------------------- | ------------------ |
| API key             | `AcsApiKey` header |
| Company ID          | `Company_ID`       |
| Company password    | `Company_Password` |
| User ID             | `User_ID`          |
| User password       | `User_Password`    |
| Billing code        | `Billing_Code`     |
| Sender display name | `Sender`           |

`Company_*` and `User_*` go in every body below.

### Request and response envelope

```json
{
	"ACSAlias": "ACS_Create_Voucher",
	"ACSInputParameters": {}
}
```

```json
{
	"ACSExecution_HasError": false,
	"ACSExecutionErrorMessage": "",
	"ACSOutputResponce": {
		"ACSValueOutput": [],
		"ACSTableOutput": { "Table_Data": [] }
	}
}
```

The response property is spelled `ACSOutputResponce`. Treat the call as failed when `ACSExecution_HasError` is true, or when the method returns `Error_Message` / `error_message` and no voucher number.

ACS sometimes returns HTTP 200 with `fill data error` or `σφάλμα συμπλήρωσης δεδομένων`. That message is often transient. Retry the same create.

### Voucher flow

1. `ACS_Create_Voucher` — store `Voucher_No`.
2. `ACS_Print_Voucher` — the voucher must be printed before it can join a pickup list.
3. `ACS_Issue_Pickup_List` for that pickup date. ACS does not recognise vouchers that were never put on a pickup list.
4. `ACS_Print_Pickup_List` with the returned `PickupList_No`.
5. `ACS_Delete_Voucher` only while the voucher can still be cancelled (before the carrier has collected it).

### `ACS_Create_Voucher`

Creates one voucher for Greece. `Item_Quantity` greater than 1 creates a multi-piece shipment under one main `Voucher_No`.

```json
{
	"ACSAlias": "ACS_Create_Voucher",
	"ACSInputParameters": {
		"Company_ID": "COMPANY",
		"Company_Password": "COMPANY_PASS",
		"User_ID": "USER",
		"User_Password": "USER_PASS",
		"Language": "GR",
		"Billing_Code": "2ΑΘ999999",
		"Sender": "ESHOP",
		"Charge_Type": 2,
		"Billing_Category": "2",
		"Pickup_Date": "2026-11-25",
		"Recipient_Name": "TEST RECIPIENT",
		"Recipient_Address": "P. RALLI",
		"Recipient_Address_Number": "45",
		"Recipient_Zipcode": "17778",
		"Recipient_Region": "TAVROS",
		"Recipient_Phone": "2115005000",
		"Recipient_Cell_Phone": "2115005000",
		"Recipient_Country": "GR",
		"Delivery_Notes": "Call before delivery",
		"Item_Quantity": 1,
		"Weight": 0.5,
		"Cod_Ammount": 0,
		"order_ref": "ORD-12345"
	}
}
```

| Field                                      | Value                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Charge_Type`                              | `2` sender pays. ACS also accepts `4` when the recipient pays.                                                                                                 |
| `Billing_Category`                         | `"2"` on the working domestic create.                                                                                                                          |
| `Recipient_Country`                        | `GR`. Street and street number are separate fields. Send `Recipient_Address_Number` as `null` when there is no number. Do not glue the number onto the street. |
| `Recipient_Phone` / `Recipient_Cell_Phone` | Same national number.                                                                                                                                          |
| `Weight`                                   | Kilograms. Dot decimal. Default `0.5` when the order has no weight.                                                                                            |
| `Cod_Ammount`                              | Euros, dot decimal, two places (`50.5`). The name is spelled `Ammount`. Send `0` when there is no cash on delivery.                                            |
| `Acs_Delivery_Products`                    | Set to `"COD"` only when `Cod_Ammount` is greater than 0. Omit it otherwise. Other ACS product codes include `SAT` (Saturday) and `INS` (insurance).           |
| `order_ref`                                | Merchant order reference.                                                                                                                                      |
| `Delivery_Notes`                           | Optional. `null` when empty.                                                                                                                                   |
| `Item_Quantity`                            | Piece count. Default `1`.                                                                                                                                      |

ACS samples also include `Cod_Payment_Way` (`0`). The working create does not send it.

Success is `ACSOutputResponce.ACSValueOutput[0].Voucher_No`. Failure text is `Error_Message` on that same object.

Cyprus (`Recipient_Country` = `CY`) needs a `Content_Type_ID` from `ACS_Get_Content_Types`. This payload is the Greece create.

### `ACS_Print_Voucher`

Returns the label PDF as base64.

```json
{
	"ACSAlias": "ACS_Print_Voucher",
	"ACSInputParameters": {
		"Company_ID": "COMPANY",
		"Company_Password": "COMPANY_PASS",
		"User_ID": "USER",
		"User_Password": "USER_PASS",
		"Language": "GR",
		"Voucher_No": "7400271992",
		"Print_Type": 1,
		"Start_Position": 0
	}
}
```

| Field            | Value                                                                       |
| ---------------- | --------------------------------------------------------------------------- |
| `Print_Type`     | `1` thermal. `2` A4 laser.                                                  |
| `Start_Position` | `0` for thermal, for 1-up A4, and for 4-up A4. `1` for 3-up A4 (slots 1–3). |
| `Voucher_No`     | One number, or up to 10 numbers separated by commas.                        |

Read the PDF from the first `ACSValueOutput` entry:

- `ACSObjectOutput` as a base64 string, or
- `ACSObjectOutput.PDFData`, or
- an array of objects that each have `PDFData`.

### `ACS_Issue_Pickup_List`

Closes the day’s vouchers. Call it after every voucher for that date has been printed.

```json
{
	"ACSAlias": "ACS_Issue_Pickup_List",
	"ACSInputParameters": {
		"Company_ID": "COMPANY",
		"Company_Password": "COMPANY_PASS",
		"User_ID": "USER",
		"User_Password": "USER_PASS",
		"Language": "GR",
		"Pickup_Date": "2026-11-25",
		"MyData": null
	}
}
```

Success is `ACSValueOutput[0].PickupList_No` when that value is present and is not the string `"null"`.

If `Unprinted_Found` is greater than 0, ACS refused the list because some vouchers are still unprinted. Those numbers are in `ACSTableOutput.Table_Data[].Unprinted_Vouchers`. Print them, then issue the list again. `Error_Message` on `ACSValueOutput[0]` describes the failure.

### `ACS_Print_Pickup_List`

```json
{
	"ACSAlias": "ACS_Print_Pickup_List",
	"ACSInputParameters": {
		"Company_ID": "COMPANY",
		"Company_Password": "COMPANY_PASS",
		"User_ID": "USER",
		"User_Password": "USER_PASS",
		"Language": "GR",
		"Mass_Number": "PICKUPLIST_NO",
		"Pickup_Date_List": "2026-11-25"
	}
}
```

`Mass_Number` is the `PickupList_No` from the issue call. The PDF is `ACSValueOutput[0].ACSObjectOutput.PDFData`.

### `ACS_Delete_Voucher`

```json
{
	"ACSAlias": "ACS_Delete_Voucher",
	"ACSInputParameters": {
		"Company_ID": "COMPANY",
		"Company_Password": "COMPANY_PASS",
		"User_ID": "USER",
		"User_Password": "USER_PASS",
		"Language": "GR",
		"Voucher_No": "7400271992"
	}
}
```

Read `ACSTableOutput.Table_Data[0]`. Success is an empty or missing `error_message`. Otherwise show `error_message`.

---

## Speedex

SOAP 1.1, document/literal, against the AccessPoint ASMX service.

|          | Production                           | Demo                                    |
| -------- | ------------------------------------ | --------------------------------------- |
| Endpoint | `https://spdxws.gr/accesspoint.asmx` | `https://devspdxws.gr/accesspoint.asmx` |
| WSDL     | same URL + `?WSDL`                   | same URL + `?WSDL`                      |

|                  |                                                                           |
| ---------------- | ------------------------------------------------------------------------- |
| Target namespace | `https://spdxws.gr/`                                                      |
| SOAPAction       | `https://spdxws.gr/{OperationName}`                                       |
| Binding          | `AccessPointSoap` (SOAP 1.1). SOAP 1.2 is also published on the same URL. |

Every call after login sends the `sessionID` string from `CreateSession`. Sessions last about one hour. Cache one session per username and refresh it a few minutes early. Keep the id as a string. It can be larger than a 64-bit integer. If a later call fails on a cached session, drop it, call `CreateSession` again, and retry that call once.

`returnCode` `1` means success on every operation below. The human-readable failure is `returnMessage`. `CreateBOL` can also return per-row text in `statusList`.

### Credentials Speedex must issue

| Field        | Sent as                  |
| ------------ | ------------------------ |
| Username     | `CreateSession.username` |
| Password     | `CreateSession.password` |
| Agreement id | `BOL.Snd_agreement_id`   |
| Customer id  | `BOL.SND_Customer_Id`    |

### `CreateSession`

```xml
POST /accesspoint.asmx HTTP/1.1
Host: spdxws.gr
Content-Type: text/xml; charset=utf-8
SOAPAction: "https://spdxws.gr/CreateSession"

<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="https://spdxws.gr/">
  <soap:Body>
    <tns:CreateSession>
      <tns:username>USER</tns:username>
      <tns:password>PASS</tns:password>
    </tns:CreateSession>
  </soap:Body>
</soap:Envelope>
```

Response body (inside `CreateSessionResponse`):

| Field           | Type   | Meaning                   |
| --------------- | ------ | ------------------------- |
| `sessionId`     | string | Pass this to later calls. |
| `returnCode`    | int    | `1` on success.           |
| `returnMessage` | string | Failure text.             |

A `sessionId` of `100` means the username or password was rejected.

`DestroySession` takes `sessionID` and returns `returnCode` / `returnMessage`.

### `CreateBOL`

Creates the voucher. `tableFlag` `3` is the value the working integration sends.

There is no city field on the published `BOL` type. Put the street and the street number in `RCV_Addr1` (50 characters). Routing uses `RCV_Zip_Code`.

```xml
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="https://spdxws.gr/">
  <soap:Body>
    <tns:CreateBOL>
      <tns:sessionID>SESSION_ID</tns:sessionID>
      <tns:inListPod>
        <tns:BOL>
          <tns:_cust_Flag>0</tns:_cust_Flag>
          <tns:Items>1</tns:Items>
          <tns:Paratiriseis_2853_1>Call first</tns:Paratiriseis_2853_1>
          <tns:PayCode_Flag>1</tns:PayCode_Flag>
          <tns:Pod_Amount_Cash>0</tns:Pod_Amount_Cash>
          <tns:RCV_Addr1>P. Ralli 45</tns:RCV_Addr1>
          <tns:RCV_Country>GR</tns:RCV_Country>
          <tns:RCV_Name>TEST RECIPIENT</tns:RCV_Name>
          <tns:RCV_Tel1>2115005000</tns:RCV_Tel1>
          <tns:RCV_Zip_Code>17778</tns:RCV_Zip_Code>
          <tns:Saturday_Delivery>0</tns:Saturday_Delivery>
          <tns:Security_Value>0</tns:Security_Value>
          <tns:Snd_agreement_id>AGREEMENT</tns:Snd_agreement_id>
          <tns:SND_Customer_Id>CUSTOMER</tns:SND_Customer_Id>
          <tns:Voucher_Weight>2</tns:Voucher_Weight>
        </tns:BOL>
      </tns:inListPod>
      <tns:tableFlag>3</tns:tableFlag>
    </tns:CreateBOL>
  </soap:Body>
</soap:Envelope>
```

`BOL` fields used for a domestic sender-paid voucher:

| Field                 | Type   | Value                                                |
| --------------------- | ------ | ---------------------------------------------------- |
| `_cust_Flag`          | int    | `0`                                                  |
| `Items`               | int    | Piece count. Default `1`.                            |
| `PayCode_Flag`        | int    | `1`                                                  |
| `Pod_Amount_Cash`     | double | Cash on delivery in euros. `0` when there is none.   |
| `RCV_Name`            | string | Recipient name.                                      |
| `RCV_Addr1`           | string | Street and number, trimmed to 50 characters.         |
| `RCV_Country`         | string | `GR`                                                 |
| `RCV_Tel1`            | string | National phone.                                      |
| `RCV_Zip_Code`        | string | Postal code.                                         |
| `Voucher_Weight`      | double | Kilograms. Default `2` when the order has no weight. |
| `Saturday_Delivery`   | int    | `0`                                                  |
| `Security_Value`      | int    | `0`                                                  |
| `Snd_agreement_id`    | string | Agreement id from Speedex.                           |
| `SND_Customer_Id`     | string | Customer id from Speedex.                            |
| `Paratiriseis_2853_1` | string | Delivery comments, trimmed to 20 characters.         |

The WSDL also defines, and the working create leaves them unset: `MasterId`, `Members`, `Shipping_Agent`, `No`, `BranchBankCode`, `Comments_2853_1`–`3`, `Paratiriseis_2853_2`, `Paratiriseis_2853_3`, `Pod_Amount_Description`, `Time_Limit`, `voucher_code` (output).

`CreateBOLResponse`:

| Field                         | Meaning                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `returnCode`                  | `1` on success.                                                                            |
| `returnMessage`               | Failure text.                                                                              |
| `outListPod.BOL.voucher_code` | The new voucher number. `BOL` may be one object or a list. Read the first.                 |
| `statusList.string`           | Per-row error text when create fails. Prefer this over `returnMessage` when it is present. |

### `GetBOLPdf`

Label PDF. Call it with the `voucher_code` from `CreateBOL`.

```xml
<tns:GetBOLPdf>
  <tns:sessionID>SESSION_ID</tns:sessionID>
  <tns:voucherIDs>
    <tns:string>VOUCHER_CODE</tns:string>
  </tns:voucherIDs>
  <tns:perVoucher>false</tns:perVoucher>
  <tns:paperType>1</tns:paperType>
</tns:GetBOLPdf>
```

| Field        | Value                                 |
| ------------ | ------------------------------------- |
| `voucherIDs` | One or more `string` voucher codes.   |
| `perVoucher` | `false` returns one combined PDF.     |
| `paperType`  | `1` A4, `2` A5, `3` 10×21 cm, `4` A6. |

On `returnCode` `1`, the label is base64 in `GetBOLPdfResult.Voucher.pdf` (`Voucher` may be one object or a list). `Voucher.VoucherID` is the voucher number.

### `CancelBOL`

```xml
<tns:CancelBOL>
  <tns:sessionID>SESSION_ID</tns:sessionID>
  <tns:voucherID>VOUCHER_CODE</tns:voucherID>
</tns:CancelBOL>
```

Success is `returnCode` `1`. Otherwise use `returnMessage`.

### Public tracking URL

`https://www.speedex.gr/isapohi.asp?voucher_code={voucher}&searcggo=Submit`

The query parameter `searcggo` is spelled that way on the carrier site.

---

## What each create needs from the order

| Order field     | ACS                                            | Speedex                                       |
| --------------- | ---------------------------------------------- | --------------------------------------------- |
| Recipient name  | `Recipient_Name`                               | `RCV_Name`                                    |
| Street          | `Recipient_Address`                            | joined into `RCV_Addr1`                       |
| Street number   | `Recipient_Address_Number`                     | joined into `RCV_Addr1`                       |
| Area / city     | `Recipient_Region`                             | not a BOL field; zip code routes the shipment |
| Postal code     | `Recipient_Zipcode`                            | `RCV_Zip_Code`                                |
| Phone           | `Recipient_Phone` and `Recipient_Cell_Phone`   | `RCV_Tel1`                                    |
| Comments        | `Delivery_Notes`                               | `Paratiriseis_2853_1` (20 chars)              |
| Pieces          | `Item_Quantity`                                | `Items`                                       |
| Weight (kg)     | `Weight`                                       | `Voucher_Weight`                              |
| COD (euros)     | `Cod_Ammount` plus `Acs_Delivery_Products=COD` | `Pod_Amount_Cash`                             |
| Order reference | `order_ref`                                    | not sent on `CreateBOL`                       |
| Country         | `Recipient_Country=GR`                         | `RCV_Country=GR`                              |
