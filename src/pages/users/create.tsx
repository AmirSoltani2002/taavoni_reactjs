import { useEffect, useMemo, useState, type HTMLInputTypeAttribute } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getTable, postTable } from "@/general";
import { toast } from "sonner";
import { useSearchParams } from "react-router-dom";
import { REGULAR_USER_TYPE_OPTIONS, type User } from "./columns";
import FInput from "@/components/ui/functional-input";
import { parseUserIdentifier } from "@/lib/user-identifier";

// User type based on columns.tsx

const initialState: User = {
  name: undefined,
  lastName: undefined,
  email: undefined,
  password: undefined,
  mobile: undefined,
  homePhone: undefined,
  workPhone: undefined,
  nationalNumber: undefined,
  address: undefined,
  sex: undefined,
  birthDay: undefined,
  type: null,
  isargaryType: 'none',
};


type UserCreateProps = {
  initialValues?: User;
  onSubmit?: (values: User) => void;
  isEdit?: boolean;
};

export default function UserCreate({ initialValues, onSubmit, isEdit }: UserCreateProps) {
  const [form, setForm] = useState<User>(initialValues || initialState);
  const [viewer, setViewer] = useState<User | null>(null);
  const [identifierInput, setIdentifierInput] = useState(initialValues?.identifier?.toString() ?? '');
  const canEditIdentifier = viewer?.type === 'admin' || viewer?.type === 'system';
  useEffect(() => {
    getTable('users/profile', setViewer, false);
  }, []);
  const [searchParams] = useSearchParams();
  const urlType = isEdit ? initialValues?.type ?? null : searchParams.get("type");
  const FIELDS = useMemo(() => {
    const fields: {
      title?: string;
      name: keyof User;
      isRequired?: boolean;
      type?: HTMLInputTypeAttribute | 'select';
      options?: { label: string; value: string }[];
      className?: string;
      hideWhenEdit?: boolean;
      hideWhenNotAdmin?: boolean;
    }[] = [
      {
        title: 'نام',
        name: 'name',
        isRequired: true,
        hideWhenNotAdmin: false,
      },
      {
        title: 'نام خانوادگی',
        name: 'lastName',
        isRequired: true,
        hideWhenNotAdmin: false,
      },
      {
        title: 'جنسیت',
        name: 'sex',
        isRequired: true,
        hideWhenNotAdmin: false,
        type: 'select',
        options: [
          { label: 'مرد', value: 'male' },
          { label: 'خانم', value: 'female' },
        ],
      },
      {
        title: 'کد ملی',
        name: 'nationalNumber',
        isRequired: true,
        hideWhenNotAdmin: false,
      },
      {
        title: 'پست الکترونیک',
        name: 'email',
        isRequired: false,
        type: 'email',
        hideWhenNotAdmin: true,
      },
      {
        title: 'رمز عبور',
        name: 'password',
        isRequired: true,
        hideWhenEdit: true,
        hideWhenNotAdmin: false,
        type: 'password',
      },
      {
        title: 'تلفن همراه',
        name: 'mobile',
        type: 'tel',
        isRequired: !isEdit,
        hideWhenNotAdmin: !isEdit,
      },
      {
        title: 'نشانی',
        name: 'address',
        isRequired: false,
        className: "col-span-2",
        hideWhenNotAdmin: true,
      },
      {
        title: 'تاریخ تولد',
        name: 'birthDay',
        type: 'date',
        isRequired: false,
        hideWhenNotAdmin: true,
      }
    ];
    if(urlType !== 'admin' && urlType !== 'system') {
      fields.push({
        title: 'نوع عضویت',
        name: 'type',
        isRequired: true,
        hideWhenNotAdmin: false,
        type: 'select',
        options: REGULAR_USER_TYPE_OPTIONS,
      });
    }
    return fields;
  }, [urlType, isEdit]);
  useEffect(() => {
    if ((urlType === 'admin' || urlType === 'system') && !form.type) {
      setForm((prev) => ({ ...prev, type: urlType }));
    }
  }, [urlType, form.type]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev: User) => ({ ...prev, [name]: value }));
  };

  const handleSelect = (name: keyof User, value: string | number) => {
    setForm((prev: User) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEdit && !canEditIdentifier) return;
    const hasValidRegularType = REGULAR_USER_TYPE_OPTIONS.some(option => option.value === form.type);
    const isAdministrativeType = urlType === 'admin' || urlType === 'system';
    if (!isEdit && !isAdministrativeType && !hasValidRegularType) {
      toast.error('لطفا نوع عضویت را مشخص کنید');
      return;
    }
    const identifier = parseUserIdentifier(identifierInput);
    // Filter out empty strings before submitting
    const cleanedForm = Object.fromEntries(
      Object.entries(form).filter(([, value]) => value !== ''),
    ) as Partial<User>;
    
    if (!isEdit && (urlType === 'admin' || urlType === 'system')) cleanedForm.type = urlType;
    if (isEdit) {
      delete cleanedForm.password;
      delete cleanedForm.accepted;
      if (initialValues?.mobile && form.mobile === '') cleanedForm.mobile = null;
    }
    delete cleanedForm.identifier;
    if (canEditIdentifier) cleanedForm.identifier = identifier;

    if (onSubmit) {
      onSubmit(cleanedForm as User);
    } else {
      postTable('users/admin', cleanedForm, () => {
        toast.success('کاربر با موفقیت ایجاد شد');
        setIdentifierInput('');
        // Reset form - create new object and ensure string fields are empty strings (not undefined) for controlled inputs
        setForm({
          ...initialState,
          name: '',
          lastName: '',
          email: '',
          password: '',
          mobile: '',
          homePhone: '',
          workPhone: '',
          nationalNumber: '',
          address: '',
          sex: '',
          birthDay: '',
        });
      });
    }
  };
  const NAME_TO_DISPLAY = (urlType === 'admin') ? 'ادمین' : 'کاربر'
  return (
    <div className="container mx-auto max-w-xl py-10">
  <h1 className="text-2xl font-bold mb-6">{
    isEdit 
    ? `ویرایش ${NAME_TO_DISPLAY}` 
    : `ایجاد ${NAME_TO_DISPLAY} جدید`}</h1>
  <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {FIELDS.map(item => (
            <FInput<User> 
              key={item.name.toString()}
              values={form} 
              item={item} 
              handleChange={handleChange} 
              handleSelect={handleSelect}
              isEdit={isEdit}
              urlType={urlType} 
            />
          ))}
          {(isEdit || canEditIdentifier) && (
            <div>
              <label htmlFor="user-id">کد شناسه</label>
              <Input
                id="user-id"
                value={identifierInput}
                onChange={event => setIdentifierInput(event.target.value)}
                readOnly={!canEditIdentifier}
                className={!canEditIdentifier ? 'bg-muted text-muted-foreground' : undefined}
              />
            </div>
          )}
        </div>
        <Button type="submit" disabled={!isEdit && !canEditIdentifier} className="w-full mt-4">{`${isEdit ? 'تغییر' : 'افزودن'} ${NAME_TO_DISPLAY}`}</Button>
      </form>
    </div>
  );
}
