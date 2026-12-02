"use client";

import Link from "next/link";
import { trackEvent } from "@/utils/rybbit";
import { LayoutGridIcon, PlusIcon } from "lucide-react";

import { useGetUserCategories } from "@/hooks/use-get-user-categories";
import { useGetUserFilters } from "@/hooks/use-get-user-filters";
import { buttonVariants } from "@/components/ui/button";
import { Typography } from "@/components/shared/typography";

export function MyFiltersHeading() {
  const { data: filters } = useGetUserFilters();
  const { data: categories } = useGetUserCategories();

  if (!filters?.length && !categories?.length) {
    return <Typography variant='h1'>My Filters</Typography>;
  }

  return (
    <div className='md:flex md:items-center md:justify-between'>
      <div className='min-w-0 flex-1'>
        <Typography variant='h1'>My Filters</Typography>
      </div>
      <div className='mt-4 flex gap-2 md:mt-0 md:ml-4'>
        {/* Fork: every filter as a Stream Deck key, categories as folders. */}
        <a
          href='/api/stream-deck/profile'
          download
          title='Download a Stream Deck profile: one key per filter, one folder per category'
          className={buttonVariants({ variant: "outline" })}
        >
          <LayoutGridIcon aria-hidden='true' />
          Stream Deck
        </a>
        <Link
          href='/my-filters/new-filter'
          onClick={() => {
            trackEvent("new_filter_clicked");
          }}
          className={buttonVariants()}
        >
          <PlusIcon aria-hidden='true' />
          New Filter
        </Link>
      </div>
    </div>
  );
}
